import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface HologramShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The projection's tint; the rim glow and the sweep are deeper tones of it. Any CSS color. @default "#4dccff" */
  color?: string;
  /** The projection's brightness, from 0 to 2. @default 1 */
  intensity?: number;
  /** How dense the drifting scan ripples are, from 0 (none) to 3. @default 1 */
  scanlines?: number;
  /** How far apart red, green and blue sample the bands, from 0 to 2. @default 1 */
  split?: number;
  /** How steady the power is, from 0 (dimmer, flickering often) to 1 (bright, rarely dipping). @default 1 */
  stability?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "radial-gradient(70% 70% at 50% 50%,transparent 65%,color-mix(in srgb,var(--shader-tint,#4dccff) 45%,transparent)), radial-gradient(60% 50% at 45% 50%,#02061a99,transparent), repeating-linear-gradient(150deg,color-mix(in srgb,var(--shader-tint,#4dccff) 40%,#10205a) 0,#081230 9%,color-mix(in srgb,var(--shader-tint,#4dccff) 20%,#123a3a) 18%,color-mix(in srgb,var(--shader-tint,#4dccff) 20%,#2a2a78) 27%,color-mix(in srgb,var(--shader-tint,#4dccff) 40%,#10205a) 36%)";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  intensity: f32,
  stability: f32,
  scanlines: f32,
  split: f32,
  tint: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

// shadcn.io's sin hash, with lattice points wrapped to ±4096 so it keeps its
// precision as time grows; the noise repeats every 8192 cells, so time
// offsets wrap at that period without a seam.
fn hash(p: vec2f) -> f32 {
  let q = p - 8192.0 * floor(p / 8192.0 + 0.5);
  return fract(sin(dot(q, vec2f(127.1, 311.7))) * 43758.5453);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let w = f * f * (3.0 - 2.0 * f);
  let a = hash(i);
  let b = hash(i + vec2f(1.0, 0.0));
  let c = hash(i + vec2f(0.0, 1.0));
  let d = hash(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

fn wrap(x: f32) -> f32 {
  return x - 8192.0 * floor(x / 8192.0);
}

// A rare event, at most one per 2 s slot: it fades in over 0.3 s, holds
// and fades out, so nothing ever strobes.
fn event(t: f32, chance: f32, seed: f32) -> f32 {
  let slot = floor(t * 0.5);
  let x = t * 0.5 - slot;
  let fire = step(1.0 - chance, hash(vec2f(slot, seed)));
  let at = 0.1 + 0.4 * hash(vec2f(slot, seed + 1.0));
  return fire * smoothstep(at, at + 0.15, x) * (1.0 - smoothstep(at + 0.2, at + 0.4, x));
}

fn interference(uv: vec2f, t: f32) -> f32 {
  let w1 = sin(uv.x * 15.0 + t * 2.0) * cos(uv.y * 10.0 + t * 1.5);
  let w2 = sin(uv.x * 8.0 - t * 1.8) * cos(uv.y * 12.0 - t * 2.2);
  let w3 = sin(uv.x * 20.0 + uv.y * 15.0 + t);
  return (w1 * 0.4 + w2 * 0.3 + w3 * 0.3) * 0.5 + 0.5;
}

fn scan(uv: vec2f, t: f32, density: f32) -> f32 {
  let s1 = sin((uv.y + t * 0.1) * density * 40.0);
  let s2 = sin((uv.y - t * 0.05) * density * 25.0);
  let burst = sin(uv.y * 5.0 + t * 3.0) * event(t, 0.3, 7.0);
  return (s1 * 0.3 + s2 * 0.2 + burst * 0.5) * 0.5 + 0.7;
}

// Power: a slow 5% wobble, rare eased dips of 30% (more often when
// unstable) and soft patches that dim by 30%.
fn flicker(uv: vec2f, t: f32, stability: f32) -> f32 {
  let power = noise(vec2f(wrap(t * 1.5), 0.0));
  let dip = event(t, mix(0.4, 0.08, stability), 3.0);
  let edge = 0.7 + stability * 0.2;
  let patch_ = smoothstep(edge - 0.04, edge + 0.04, noise(uv * 3.0 + wrap(t * 2.0)));
  let base = 0.7 + stability * 0.3;
  let level = base * (1.0 - dip * 0.3) * (1.0 - patch_ * 0.3);
  return mix(0.3, 1.0, level * (0.875 + power * 0.05));
}

fn depth_scan(uv: vec2f, t: f32) -> f32 {
  let a = sin(t * 1.5 + uv.y * 8.0);
  let b = sin(t * 2.0 - uv.x * 6.0);
  let plane = exp(-abs(uv.y - fract(t * 0.2)) * 20.0) * 2.0;
  return (a * b * 0.3 + plane) * 0.5 + 0.5;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = vec2f(pos.x, u.resolution.y - pos.y) / u.resolution;
  let t = u.time;
  let k = u.split * 0.01;
  let red = interference(uv + vec2f(k * sin(t), 0.0), t);
  let green = interference(uv + vec2f(0.0, k * cos(t * 1.3)), t + 100.0);
  let blue = interference(uv + vec2f(-k * sin(t * 0.8), k * cos(t * 1.7)), t + 200.0);
  var col = vec3f(red, green, blue);
  col *= interference(uv, t);
  col *= scan(uv, t, u.scanlines);
  col += u.tint * vec3f(0.333, 0.375, 0.5) * depth_scan(uv, t) * 0.3;
  col *= flicker(uv, t, u.stability);
  let edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  col += u.tint * vec3f(0.667, 0.75, 1.0) * exp(-edge * 8.0) * 0.5;
  col = mix(col, col * u.tint, 0.6);
  col += (noise(uv * 100.0 + wrap(t * 10.0)) - 0.5) * 0.05;
  col *= (0.6 + u.stability * 0.4) * u.intensity;
  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * A sci-fi hologram on WebGPU: soft diagonal interference bands in blue,
 * teal and violet, with drifting scan ripples, fine grain, a rim glow and
 * a bright band sweeping up every few seconds. It runs only while it's on
 * screen and holds a still frame with reduced motion; without WebGPU it
 * shows a CSS gradient of the same bands.
 */
export const HologramShader = (props: HologramShaderProps) => {
  const {
    color = "#4dccff",
    intensity = 1,
    scanlines = 1,
    speed = 1,
    split = 1,
    stability = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{ tint: color }}
      data-slot="hologram-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      speed={Math.min(speed, 2)}
      still={2.5}
      uniforms={{ intensity, scanlines, split, stability }}
      {...rest}
    />
  );
};

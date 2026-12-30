import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface LightLeakShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The frame behind the leaks. A light one turns the leaks into stains that tint it. Any CSS colour. @default "#0d0a09" */
  backgroundColor?: string;
  /** The warm middle of a leak, between its edge and its burnt-out core. Any CSS colour. @default "#ff9a3c" */
  glowColor?: string;
  /** Film grain, from 0 (clean) to 1 (coarse). @default 0.35 */
  grain?: number;
  /** The hottest part of a leak, where it burns out. Any CSS colour. @default "#fff1d6" */
  hotColor?: string;
  /** Exposure, from 0 (no leaks) to 2 (burnt out): how far the leaks reach and how hot they get. @default 1 */
  intensity?: number;
  /** The leak's edge colour, where it first bleeds into the frame. Any CSS colour. @default "#ff4d1a" */
  leakColor?: string;
  /** How many leak sources take turns, from 1 to 3. Never more than two show at once. @default 2 */
  leaks?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "radial-gradient(45% 70% at 0% 40%,color-mix(in srgb,var(--shader-leak,#ff4d1a) 80%,transparent),transparent 70%), radial-gradient(40% 35% at 30% 0%,color-mix(in srgb,var(--shader-glow,#ff9a3c) 60%,transparent),transparent 70%), linear-gradient(var(--shader-background,#0d0a09),var(--shader-background,#0d0a09))";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  pixel_ratio: f32,
  intensity: f32,
  leaks: f32,
  grain: f32,
  leak: vec3f,
  glow: vec3f,
  hot: vec3f,
  background: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

// Seconds from one swell of a source to its next.
const PERIOD = 7.0;

// pcg2d and simplex2d from @vgpu/wgsl-std (MIT), condensed.
fn pcg2d(v: vec2u) -> vec2u {
  var h = v * 1664525u + 1013904223u;
  h.x += h.y * 1664525u;
  h.y += h.x * 1664525u;
  h ^= h >> vec2u(16u);
  h.x += h.y * 1664525u;
  h.y += h.x * 1664525u;
  h ^= h >> vec2u(16u);
  return h;
}

fn corner(cell: vec2i, d: vec2f) -> f32 {
  let i = pcg2d(bitcast<vec2u>(cell)).x & 7u;
  let axis = select(d.x, d.y, (i & 2u) != 0u);
  let sx = select(d.x, -d.x, (i & 1u) != 0u);
  let sy = select(d.y, -d.y, (i & 2u) != 0u);
  let g = select(select(axis, -axis, (i & 1u) != 0u), 0.70710678 * (sx + sy), i >= 4u);
  let t = max(0.5 - dot(d, d), 0.0);
  return t * t * t * t * g;
}

fn simplex2d(p: vec2f) -> f32 {
  let base = floor(p + vec2f((p.x + p.y) * 0.36602540));
  let cell = vec2i(base);
  let d0 = p - base + vec2f((base.x + base.y) * 0.21132487);
  let second = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), d0.x > d0.y);
  let d1 = d0 - second + vec2f(0.21132487);
  let d2 = d0 - vec2f(0.57735027);
  return 98.0 * (corner(cell, d0) + corner(cell + vec2i(second), d1) + corner(cell + vec2i(1, 1), d2));
}

// A number in 0-1 from a source and its cycle.
fn rand(i: u32, cycle: f32) -> f32 {
  return f32(pcg2d(vec2u(i, bitcast<u32>(i32(cycle)))).x >> 8u) / 16777216.0;
}

// The ACES filmic fit (Narkowicz), as in @vgpu/wgsl-std's tonemapAces.
fn aces(x: vec3f) -> vec3f {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}

fn to_linear(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

struct Leak {
  light: vec3f,
  // The stain on a light frame: the ramp without the burnt-out end, times exposure.
  dye: vec3f,
  exposure: f32,
}

// Source i of n: an edge glow that swells over the first w of each cycle,
// then rests dark. Phases are spread so no more than two show at once, and
// a new swell starts at most every PERIOD / 3 seconds. Its anchor moves
// along the edge between cycles, while it's dark.
fn leak(i: u32, n: f32, q: vec2f, aspect: f32, tint: vec3f) -> Leak {
  let fi = f32(i);
  let w = min(1.9 / n, 0.85);
  let c = u.time / PERIOD + fi / n + 0.55;
  let ph = fract(c);
  let swell = smoothstep(0.0, 0.3 * w, ph) * (1.0 - smoothstep(0.4 * w, w, ph));
  let peak = mix(0.75, 1.25, rand(i, floor(c))) * u.intensity;
  let along_at = rand(i + 7u, floor(c));
  // Source 1 bleeds from the top edge, the others from the left.
  let top = i == 1u;
  let across = select(q.x, q.y, top) + 0.06;
  let along = select(q.y - mix(0.25, 0.85, along_at), q.x - aspect * mix(0.15, 0.6, along_at), top);
  let reach = select(0.24, 0.17, top);
  let spread = select(0.32, 0.42, top);
  // Streaks across the edge, as the light slips between film layers.
  let streak = 1.0 + 0.45 * simplex2d(vec2f(along * 4.5, across * 0.7 - 0.04 * u.time) + fi * 17.0);
  // Anisotropic Gaussians, stretched along the edge.
  let d = vec2f(across / reach, along / spread);
  let shape = exp(-dot(d, d));
  let halo = exp(-dot(d, d / vec2f(3.24, 1.96)));
  let e = 2.4 * peak * swell * shape * streak;
  // Film ramp: the edge colour, then the glow, then burnt-out cream.
  let warm = mix(tint, to_linear(u.glow), smoothstep(0.5, 1.6, e));
  let ramp = mix(warm, to_linear(u.hot), smoothstep(1.6, 3.2, e));
  // Halation: a faint, wider rim in the edge colour.
  let rim = 0.08 * peak * swell * halo;
  return Leak(ramp * e + rim * tint, warm * e + rim * tint, e + rim);
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let aspect = u.resolution.x / u.resolution.y;
  let p = pos.xy / u.resolution.y;
  let t = u.time;
  // A slow, low-frequency warp: the leaks breathe instead of sitting still.
  let q = p + 0.12 * vec2f(simplex2d(p * 1.1 + vec2f(0.0, 0.05 * t)), simplex2d(p * 1.1 + vec2f(5.2, 1.3 - 0.04 * t)));
  let n = clamp(round(u.leaks), 1.0, 3.0);
  let red = to_linear(u.leak);
  // Source 2 leans magenta: the edge colour with green and blue swapped.
  let magenta = mix(red, red.xzy, 0.7);
  let a = leak(0u, n, q, aspect, red);
  let b = leak(1u, n, q, aspect, mix(red, to_linear(u.glow), 0.35));
  var light = a.light + b.light;
  var dye = a.dye + b.dye;
  var exposure = a.exposure + b.exposure;
  if (n > 2.5) {
    let c = leak(2u, n, q, aspect, magenta);
    light += c.light;
    dye += c.dye;
    exposure += c.exposure;
  }

  let ground = to_linear(u.background);
  // On a dark frame the light adds (screened after the tone curve); on a
  // light one it stains, multiplying the frame by its colour.
  let added = 1.0 - (1.0 - ground) * (1.0 - aces(light));
  let stain = ground * mix(vec3f(1.0), dye / max(exposure, 1e-4), 1.0 - exp(-1.3 * exposure));
  let light_ground = smoothstep(0.3, 0.6, dot(u.background, vec3f(0.2126, 0.7152, 0.0722)));
  var color = pow(mix(added, stain, light_ground), vec3f(1.0 / 2.2));

  // Grain in CSS pixels, re-rolled 24 times a second like film frames.
  let cell = bitcast<vec2u>(vec2i(floor(pos.xy / max(u.pixel_ratio, 1.0))));
  let frame = bitcast<u32>(i32(floor(t * 24.0)));
  let g = f32(pcg2d(cell + vec2u(frame * 7919u, frame * 104729u)).x >> 8u) / 16777216.0;
  color += (g - 0.5) * u.grain * 0.1;
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * Film light leaks on WebGPU: blooms of red, orange and magenta bleed in
 * from the left and top edges, swell until they burn to cream, and fade,
 * never more than two at once, over a near-black frame with fine grain. A
 * light `backgroundColor` turns them into stains. It runs only while it's
 * on screen and holds a still frame with reduced motion; without WebGPU it
 * shows a CSS gradient of the same leaks.
 */
export const LightLeakShader = (props: LightLeakShaderProps) => {
  const {
    backgroundColor = "#0d0a09",
    glowColor = "#ff9a3c",
    grain = 0.35,
    hotColor = "#fff1d6",
    intensity = 1,
    leakColor = "#ff4d1a",
    leaks = 2,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{
        background: backgroundColor,
        glow: glowColor,
        hot: hotColor,
        leak: leakColor,
      }}
      data-slot="light-leak-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={3.5}
      uniforms={{ grain, intensity, leaks }}
      {...rest}
    />
  );
};

import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface GlitchShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The tint of the corrupted stripes and rows. Any CSS colour. @default "#ff33cc" */
  accentColor?: string;
  /** How far the data-moshed blocks are pushed out of place, from 0 (not at all) to 2. @default 1 */
  distortion?: number;
  /** The colour split, static and pixel sparkle, from 0 (clean) to 2. @default 1 */
  intensity?: number;
  /** How fine the scanlines are, from 0.5 (wide) to 3 (fine). @default 1 */
  scanlines?: number;
  /** Animation speed, capped at 1.5 so the glitches stay under three flashes a second. @default 1 */
  speed?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "repeating-linear-gradient(180deg,rgb(0 0 0/0.3) 0 2px,transparent 2px 4px), linear-gradient(90deg,transparent 0 15%,color-mix(in srgb,var(--shader-accent,#ff33cc) 30%,black) 15% 16.5%,transparent 16.5% 18%,color-mix(in srgb,var(--shader-accent,#ff33cc) 30%,black) 18% 19.5%,transparent 19.5%), radial-gradient(30% 35% at 40% 55%,#e8e060,transparent 75%), radial-gradient(30% 35% at 78% 65%,#e060b0,transparent 75%), linear-gradient(90deg,#6a3a5a,#4a9a5a 35%,#a0a060 55%,#5a90a0 75%,#8a3a7a)";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  pixel_ratio: f32,
  intensity: f32,
  distortion: f32,
  scanlines: f32,
  accent: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

// The colour field's hash: its inputs stay small, so sin holds up. The
// lattice wraps at 1024 cells, so the drifting noise lasts any run.
fn hash_s(p: vec2f) -> f32 {
  let q = p - 1024.0 * floor(p / 1024.0 + 0.5);
  return fract(sin(dot(q, vec2f(127.1, 311.7))) * 43758.5453);
}

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  let a = hash_s(i);
  let b = hash_s(i + vec2f(1.0, 0.0));
  let c = hash_s(i + vec2f(0.0, 1.0));
  let d = hash_s(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// lowbias32 by Chris Wellons, public domain: https://github.com/skeeto/hash-prospector
fn hash_u(x0: u32) -> u32 {
  var x = x0;
  x ^= x >> 16u; x *= 0x7feb352du;
  x ^= x >> 15u; x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

// Every event's hash: a random number in 0-1 for a whole-number cell and
// clock tick, exact at any time.
fn rand(p: vec3f, salt: u32) -> f32 {
  let c = bitcast<vec3u>(vec3i(floor(p)));
  return f32(hash_u(c.x ^ hash_u(c.y ^ hash_u(c.z ^ hash_u(salt))))) / 4294967295.0;
}

// A cell's clock: it ticks once every 1/rate seconds, each cell at its own
// moment, so cells never switch together.
fn tick(cell: vec2f, rate: f32, t: f32, salt: u32) -> f32 {
  return floor(t * rate + rand(vec3f(cell, 0.0), salt));
}

// Smooth 1D noise over time.
fn wobble(x: f32, salt: u32) -> f32 {
  let i = floor(x);
  let f = fract(x);
  let a = rand(vec3f(i, 0.0, 0.0), salt);
  let b = rand(vec3f(i + 1.0, 0.0, 0.0), salt);
  return mix(a, b, f * f * (3.0 - 2.0 * f));
}

// Three value-noise channels sampled at wobbling offsets: the colour split.
fn chroma(p: vec2f, t: f32, k: f32) -> vec3f {
  let a = k * 0.01;
  let r = vnoise(p * 5.0 + vec2f(a * sin(t * 3.0), 0.0));
  let g = vnoise(p * 5.0 + vec2f(0.0, a * cos(t * 2.0)) + 100.0);
  let b = vnoise(p * 5.0 + vec2f(-a * sin(t * 1.5), a * cos(t * 4.0)) + 200.0);
  return vec3f(r, g, b);
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let frag = vec2f(pos.x, u.resolution.y - pos.y);
  let uv = frag / u.resolution;
  let px = floor(frag / u.pixel_ratio); // CSS pixels
  let t = u.time;

  // Data mosh: one block in ten is pushed out of place; each block re-rolls
  // once a second, on its own clock.
  let blk = floor(uv / 0.1);
  let bt = tick(blk, 1.0, t, 1u);
  let push = (vec2f(rand(vec3f(blk, bt), 2u), rand(vec3f(blk, bt), 3u)) - 0.5) * u.distortion * 0.1;
  let m = uv + push * step(0.9, rand(vec3f(blk, bt), 4u));

  var color = chroma(m, t, u.intensity);
  // A grid of grey blocks, each changing once a second on its own clock.
  let cell = floor(m / 0.05);
  color = mix(color, vec3f(rand(vec3f(cell, tick(cell, 1.0, t, 5u)), 6u)), 0.3);
  color += vnoise(m * 20.0 + t) * 0.2;

  // Scanlines, in CSS pixels, scrolling slowly. Never wider than 25 px:
  // wide bands would pulse the whole screen.
  let scan = smoothstep(0.0, 1.0, 0.5 + 0.5 * sin(m.y * u.resolution.y / u.pixel_ratio * 0.5 * clamp(u.scanlines, 0.5, 3.0) + t * 10.0));
  color *= 0.8 + scan * 0.4;

  // A tear: at most two a second, one at a time, for a quarter second.
  let tt = floor(t * 2.0);
  let row = floor(m.y * 50.0);
  let tear = step(0.4, rand(vec3f(tt, 0.0, 0.0), 7u)) * step(fract(t * 2.0), 0.5);
  if (tear > 0.0 && row == floor(rand(vec3f(tt, 1.0, 0.0), 7u) * 50.0)) {
    let shift = (rand(vec3f(tt, 2.0, 0.0), 7u) - 0.5) * 0.1;
    color = mix(color, chroma(vec2f(m.x + shift, m.y), t, u.intensity * 2.0), 0.8);
  }

  // Corrupted stripes (1 column in 20) and rows (1 in 50), each held for
  // 2 s on its own clock: channels swapped and dimmed to the accent.
  let col = floor(m.x * 50.0);
  let line = floor(m.y * 100.0);
  let striped = step(0.95, rand(vec3f(col, tick(vec2f(col, 0.0), 0.5, t, 8u), 0.0), 9u));
  let rowed = step(0.98, rand(vec3f(0.0, line, tick(vec2f(0.0, line), 0.5, t, 10u)), 11u));
  if (striped + rowed > 0.0) {
    color = color.gbr * u.accent * 0.45;
  }

  // A slow tint drift.
  let drift = sin(t) * 0.1;
  color += vec3f(drift, drift * 0.5, -drift * 0.3);

  // Static per CSS pixel, 24 steps a second.
  color += (rand(vec3f(px, floor(t * 24.0)), 12u) - 0.5) * 0.1 * u.intensity;

  // Now and then the picture coarsens to 1-3 px blocks, fading in and out.
  let size = (1.0 + floor(wobble(t * 5.0, 13u) * 3.0)) * u.pixel_ratio;
  let coarse = floor(m * u.resolution / size) * size / u.resolution;
  color = mix(color, chroma(coarse, t, u.intensity), smoothstep(0.9, 0.97, wobble(t * 3.0, 14u)) * 0.3);

  // Green sparkle on about 1 CSS pixel in 110, re-rolled 12 times a second.
  color += step(0.991, rand(vec3f(px, floor(t * 12.0)), 15u)) * vec3f(0.5, 1.0, 0.5) * u.intensity;

  color *= mix(1.0 - length(uv - 0.5) * 1.2, 1.0, 0.3);
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * A broken video signal on WebGPU: blotchy colour noise split into three
 * channels under scrolling scanlines, data-moshed blocks, purple stripes
 * and rows, brief tears, static and green sparkle. Every glitch runs on its
 * own clock, at most once a second per spot, so nothing strobes; `speed`
 * is capped at 1.5. It runs only while it's on screen and holds a still
 * frame with reduced motion; without WebGPU it shows a CSS picture of the
 * same signal.
 */
export const GlitchShader = (props: GlitchShaderProps) => {
  const {
    accentColor = "#ff33cc",
    distortion = 1,
    intensity = 1,
    scanlines = 1,
    speed = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{ accent: accentColor }}
      data-slot="glitch-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      speed={Math.min(speed, 1.5)}
      still={2.5}
      uniforms={{ distortion, intensity, scanlines }}
      {...rest}
    />
  );
};

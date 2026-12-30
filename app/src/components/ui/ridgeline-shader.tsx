import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface RidgelineShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** A color the far lines fade into, such as "#ff4d6d". Any CSS color; unset, every line is `lineColor`. */
  accentColor?: string;
  /** The ground under each line, which hides the lines behind it. Any CSS color. @default "#0a0a0a" */
  fillColor?: string;
  /** How tall the peaks rise, from 0 (flat lines) to 2. @default 1 */
  intensity?: number;
  /** The lines. Any CSS color. @default "#f2f2f2" */
  lineColor?: string;
  /** How many lines are stacked, from 16 to 80. @default 48 */
  lines?: number;
  /** How wide the peaks spread from the middle, from 0.2 to 1. @default 0.5 */
  spread?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "repeating-linear-gradient(180deg,transparent 0 9px,color-mix(in oklab,var(--shader-line,#f2f2f2) 18%,transparent) 9px 10px), radial-gradient(40% 30% at 50% 55%,color-mix(in oklab,var(--shader-line,#f2f2f2) 8%,transparent),transparent), linear-gradient(var(--shader-fill,#0a0a0a),var(--shader-fill,#0a0a0a))";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  pixel_ratio: f32,
  intensity: f32,
  lines: f32,
  spread: f32,
  line: vec3f,
  fill: vec3f,
  accent: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

// The stack's bottom and top baselines, as fractions of the height: at
// intensity 1 the tallest peak stays below 0.9, so the top tenth is clear.
const LOW = 0.07;
const HIGH = 0.72;

// lowbias32 by Chris Wellons, public domain.
fn hash_u(x0: u32) -> u32 {
  var x = x0;
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

fn hash21(p: vec2f) -> f32 {
  let c = bitcast<vec2u>(vec2i(floor(p)));
  return f32(hash_u(c.x ^ hash_u(c.y))) / 4294967295.0;
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let w = f * f * (3.0 - 2.0 * f);
  let a = mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), w.x);
  let b = mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), w.x);
  return mix(a, b, w.y);
}

// The bell the peaks rise in: 1 in the middle, near 0 at the sides.
fn bell_at(x: f32) -> f32 {
  let s = 0.55 * clamp(u.spread, 0.2, 1.0);
  return exp(-(x * x) / (s * s));
}

// Line row's height above its baseline at x (both in box heights): the
// bell filled with peaks from 3 octaves of value noise that slides with
// time, plus a little jitter everywhere.
fn profile(x: f32, row: f32, t: f32) -> f32 {
  let bell = bell_at(x);
  var peaks = 0.0;
  if (bell > 0.003) {
    let q = vec2f(x * 8.5, row * 0.3 + 0.12 * t);
    let n = 0.5 * noise(q) + 0.3 * noise(2.1 * q + 3.7) + 0.2 * noise(4.3 * q + 9.1);
    peaks = pow(smoothstep(0.25, 0.85, n), 2.0);
  }
  let jitter = noise(vec2f(x * 60.0, row * 1.7 + 0.3 * t)) - 0.5;
  return clamp(u.intensity, 0.0, 2.0) * (0.17 * bell * peaks + 0.012 * (0.12 + bell) * jitter);
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let res = u.resolution;
  let t = u.time;
  let x = (pos.x - 0.5 * res.x) / res.y;
  let y = (res.y - pos.y) / res.y;
  let n = clamp(floor(u.lines), 16.0, 80.0);
  let gap = (HIGH - LOW) / (n - 1.0);
  let half = 0.75 * u.pixel_ratio / res.y;
  let px = 1.0 / res.y;
  // The most any line can rise here, so the walk can skip the ones below.
  let bell = bell_at(x);
  let tallest = clamp(u.intensity, 0.0, 2.0) * (0.17 * bell + 0.006 * (0.12 + bell)) + 4.0 * half;

  // Front (bottom) to back: the first line whose fill or stroke reaches
  // the pixel hides every line behind it. Lines too low to reach are
  // skipped, and the walk always ends at the first baseline above.
  var col = u.fill;
  let first = max(0.0, floor((y - tallest - LOW) / gap));
  for (var i = first; i < n; i += 1.0) {
    let base = LOW + i * gap;
    let top = base + profile(x, i, t);
    if (y > top + 4.0 * half) {
      continue;
    }
    // The distance across the line, not straight down, so steep flanks
    // keep the stroke's width.
    let slope = (profile(x + px, i, t) - (top - base)) / px;
    let d = (y - top) / sqrt(1.0 + slope * slope);
    if (d > half + px) {
      continue;
    }
    let ink = mix(u.line, u.accent, smoothstep(0.35, 1.0, i / (n - 1.0)));
    col = mix(u.fill, ink, 1.0 - smoothstep(half - px, half + px, abs(d)));
    break;
  }
  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * Stacked ridgelines on WebGPU, after the classic pulsar plot: thin lines,
 * flat at the sides, rising into noisy peaks in the middle, each one's
 * fill hiding the lines behind it. The peaks swell and drift slowly. It
 * runs only while it's on screen and holds a still frame with reduced
 * motion; without WebGPU it shows faint CSS stripes on the same ground.
 */
export const RidgelineShader = (props: RidgelineShaderProps) => {
  const {
    accentColor,
    fillColor = "#0a0a0a",
    intensity = 1,
    lineColor = "#f2f2f2",
    lines = 48,
    spread = 0.5,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{
        accent: accentColor ?? lineColor,
        fill: fillColor,
        line: lineColor,
      }}
      data-slot="ridgeline-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={2.8}
      uniforms={{ intensity, lines, spread }}
      {...rest}
    />
  );
};

import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

const PATTERNS = { bayer: 0, noise: 1 } as const;

export interface DitherGradientShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The middle ink, between paper and ink: the warm orb. Any CSS colour. @default "#ff5b3a" */
  accentColor?: string;
  /** The darkest ink: the deep orb. Any CSS colour. @default "#1d1a2f" */
  inkColor?: string;
  /** How much of the paper the orbs cover, from 0 (bare paper) to 2. @default 1 */
  intensity?: number;
  /** How many inks the dither uses, paper included, from 2 (one bit: paper and ink) to 5. @default 3 */
  levels?: number;
  /** The paper. Any CSS colour. @default "#efe9dc" */
  paperColor?: string;
  /** The dither: an ordered 8×8 Bayer grid of cross-hatches, or a fine, even noise. @default "bayer" */
  pattern?: keyof typeof PATTERNS;
  /** The size of a dither pixel, from 1 to 8 CSS pixels. @default 3 */
  pixelSize?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "repeating-conic-gradient(color-mix(in srgb,var(--shader-ink,#1d1a2f) 7%,transparent) 0 25%,transparent 0 50%) 0 0 / 6px 6px, radial-gradient(22% 30% at 16% 26%,var(--shader-ink,#1d1a2f),transparent 75%) 0 0 / 100% 100%, radial-gradient(40% 52% at 16% 26%,var(--shader-accent,#ff5b3a),transparent 72%) 0 0 / 100% 100%, radial-gradient(38% 50% at 92% 92%,var(--shader-accent,#ff5b3a),transparent 72%) 0 0 / 100% 100%, linear-gradient(var(--shader-paper,#efe9dc),var(--shader-paper,#efe9dc)) 0 0 / 100% 100%";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  pointer: vec2f,
  time: f32,
  pixel_ratio: f32,
  pointer_active: f32,
  intensity: f32,
  pixelSize: f32,
  levels: f32,
  pattern: u32,
  paper: vec3f,
  ink: vec3f,
  accent: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

// simplex2d and pcg2d from @vgpu/wgsl-std (MIT, Vercel):
// https://github.com/vercel-labs/vgpu/tree/main/packages/wgsl-std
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

fn kernel2(cell: vec2i, d: vec2f) -> f32 {
  let t = max(0.5 - dot(d, d), 0.0);
  let i = pcg2d(bitcast<vec2u>(cell)).x & 7u;
  let axis = select(d.x, d.y, (i & 2u) != 0u);
  let sx = select(d.x, -d.x, (i & 1u) != 0u);
  let sy = select(d.y, -d.y, (i & 2u) != 0u);
  let g = select(select(axis, -axis, (i & 1u) != 0u), 0.70710678 * (sx + sy), i >= 4u);
  return t * t * t * t * g;
}

fn simplex2d(p: vec2f) -> f32 {
  let base = floor(p + vec2f((p.x + p.y) * 0.36602540));
  let cell = vec2i(base);
  let d0 = p - (base - vec2f((base.x + base.y) * 0.21132487));
  let second = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), d0.x > d0.y);
  var n = kernel2(cell, d0);
  n += kernel2(cell + vec2i(second), d0 - second + vec2f(0.21132487));
  n += kernel2(cell + vec2i(1, 1), d0 - vec2f(1.0) + vec2f(0.42264973));
  return 98.0 * n;
}

// The 8x8 Bayer threshold, built bit by bit from the cell: the bits of
// x xor y and of y, interleaved and reversed.
fn bayer8(c: vec2u) -> f32 {
  let y = c.y & 7u;
  let z = (c.x ^ c.y) & 7u;
  let m = ((z & 1u) << 5u) | ((y & 1u) << 4u) | ((z & 2u) << 2u) | ((y & 2u) << 1u) | ((z & 4u) >> 1u) | ((y & 4u) >> 2u);
  return (f32(m) + 0.5) / 64.0;
}

// Interleaved gradient noise (Jorge Jimenez, 2014): even, fine-grained.
fn ign(c: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(c, vec2f(0.06711056, 0.00583715))));
}

fn orb(p: vec2f, c: vec2f, r: f32) -> f32 {
  let d = p - c;
  return exp(-dot(d, d) / (2.0 * r * r));
}

// The ramp: paper at 0, the accent at 0.5, ink at 1.
fn ramp(x: f32) -> vec3f {
  return select(mix(u.accent, u.ink, 2.0 * x - 1.0), mix(u.paper, u.accent, 2.0 * x), x < 0.5);
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  // Snap to dither pixels, and sample the field at each one's centre.
  let size = clamp(u.pixelSize, 1.0, 8.0) * u.pixel_ratio;
  let cell = floor(pos.xy / size);
  let s = (cell + 0.5) * size;
  let aspect = u.resolution.x / u.resolution.y;
  var p = (s - 0.5 * u.resolution) / u.resolution.y * vec2f(1.0, -1.0);
  let t = u.time * 0.6;

  // A slow, low warp, so the orbs aren't perfect circles.
  let q = p * 1.2 + vec2f(0.0, t * 0.04);
  p += 0.07 * vec2f(simplex2d(q), simplex2d(q + vec2f(17.3, 9.1)));

  // Three orbs on Lissajous paths, mostly to the sides of the middle.
  let span = vec2f(0.5 * aspect - 0.15, 0.36);
  let warm = orb(p, span * vec2f(sin(t * 0.21 + 1.0), -cos(t * 0.17)), 0.27);
  let deep = orb(p, span * vec2f(sin(t * 0.13 + 4.0), sin(t * 0.19 + 2.0)), 0.21);
  let glow = orb(p, span * 0.6 * vec2f(cos(t * 0.11), sin(t * 0.23 + 3.0)), 0.2);
  // With interactive, a smaller orb of paper light follows the pointer,
  // fading in over the box and out when the pointer leaves.
  let mouse = (u.pointer - 0.5 * u.resolution) / u.resolution.y * vec2f(1.0, -1.0);
  let hand = orb(p, mouse, 0.12) * u.pointer_active;

  // The field eases off in the middle, which stays calm for text.
  let calm = mix(0.5, 1.0, smoothstep(0.15, 0.8, length(p / vec2f(0.5 * aspect, 0.5))));
  let v = clamp(u.intensity * (0.55 * warm + deep) * calm - 0.5 * glow - 0.7 * hand, 0.0, 1.0);

  let n = clamp(floor(u.levels), 2.0, 5.0) - 1.0;
  let threshold = select(bayer8(bitcast<vec2u>(vec2i(cell))), ign(cell), u.pattern == 1u);
  let level = min(floor(v * n + threshold), n);
  return vec4f(clamp(ramp(level / n), vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * A 1-bit gradient on WebGPU: three soft orbs, warm, deep and a paper
 * glow, drift and cross on paper, every pixel snapped to an ordered dither
 * in two to five inks, like an old Mac or a Playdate screen. With
 * `interactive`, a small orb of paper light follows the pointer. It runs
 * only while it's on screen and holds a still frame with reduced motion;
 * without WebGPU it shows a CSS gradient in the same inks.
 */
export const DitherGradientShader = (props: DitherGradientShaderProps) => {
  const {
    accentColor = "#ff5b3a",
    inkColor = "#1d1a2f",
    intensity = 1,
    interactive = false,
    levels = 3,
    paperColor = "#efe9dc",
    pattern = "bayer",
    pixelSize = 3,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{ accent: accentColor, ink: inkColor, paper: paperColor }}
      data-slot="dither-gradient-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      interactive={interactive}
      still={2.4}
      uniforms={{
        intensity,
        levels,
        pattern: PATTERNS[pattern],
        pixelSize,
      }}
      {...rest}
    />
  );
};

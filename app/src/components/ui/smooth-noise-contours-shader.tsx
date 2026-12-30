// Based on "Smooth Noise Contours" by Shane
// (https://www.shadertoy.com/view/ldscWH), CC BY-SA 4.0.
// This file is CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/

import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface SmoothNoiseContoursShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** How deep each terrace edge's emboss is, from 0 (flat) to 2. @default 1 */
  emboss?: number;
  /** Turns the palette's hue, in turns: 0.5 makes the heat cool blue. @default 0 */
  hue?: number;
  /** How many terraces the terrain is cut into, from 3 to 16. @default 9 */
  levels?: number;
  /** The thin highlight along each terrace edge. Any CSS colour. @default "#80b3ff" */
  lineColor?: string;
  /** The size of the islands, from 0.5 to 2: higher packs in more, smaller ones. @default 1 */
  scale?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "repeating-radial-gradient(ellipse at 50% 50%,transparent 0 26px,color-mix(in srgb,var(--shader-line,#80b3ff) 45%,transparent) 27px 28px), radial-gradient(60% 65% at 50% 52%,#ffb21e 0 8%,#e8701a 20%,#c4461a 35%,#7a1e24 55%,#3a1418 65%,#161616 75%)";

const FRAGMENT = /* wgsl */ `
// Based on "Smooth Noise Contours" by Shane
// (https://www.shadertoy.com/view/ldscWH), CC BY-SA 4.0. This shader is
// CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/
// Ported to WGSL; the sine hash is replaced by an integer one.
struct Params {
  resolution: vec2f,
  time: f32,
  pixel_ratio: f32,
  scale: f32,
  levels: f32,
  emboss: f32,
  hue: f32,
  line: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

// The last noise value func() saw.
var<private> ns: f32;

// A smooth fract: the sawtooth's drop is spread over sm pixels.
fn s_fract(x: f32, sm: f32) -> f32 {
  var v = vec2f(fract(x), fwidth(x) * sm);
  v += (1.0 - 2.0 * v) * step(v.y, v.x);
  return clamp(1.0 - v.x / v.y, 0.0, 1.0);
}

fn s_floor(x: f32) -> f32 {
  return x - s_fract(x, 1.0);
}

fn rot_hue(p: vec3f, a: f32) -> vec3f {
  let cs = sin(vec2f(1.570796, 0.0) + a);
  let hr = mat3x3f(0.299, 0.587, 0.114, 0.299, 0.587, 0.114, 0.299, 0.587, 0.114)
    + mat3x3f(0.701, -0.587, -0.114, -0.299, 0.413, -0.114, -0.300, -0.588, 0.886) * cs.x
    + mat3x3f(0.168, 0.330, -0.497, -0.328, 0.035, 0.292, 1.250, -1.050, -0.203) * cs.y;
  return clamp(p * hr, vec3f(0.0), vec3f(1.0));
}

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

// A random vector in -1..1 per lattice point.
fn hash33(p: vec3f) -> vec3f {
  let c = bitcast<vec3u>(vec3i(round(p)));
  let h = hash_u(c.x ^ hash_u(c.y ^ (c.z * 0x9e3779b9u)));
  // Three values from one: odd multipliers stir the high bits.
  let v = (vec3u(h) * vec3u(1u, 0x9e3779b9u, 0x85ebca6bu)) >> vec3u(8u);
  return vec3f(v) / 8388608.0 - 1.0;
}

// Simplex-style noise on a tetrahedral lattice.
fn tetra_noise(q: vec3f) -> f32 {
  let i = floor(q + dot(q, vec3f(1.0 / 3.0)));
  let p = q - (i - dot(i, vec3f(1.0 / 6.0)));
  let s = step(p.yzx, p);
  let i1 = min(s, 1.0 - s.zxy);
  let i2 = max(s, 1.0 - s.zxy);
  let p1 = p - i1 + 1.0 / 6.0;
  let p2 = p - i2 + 1.0 / 3.0;
  let p3 = p - 0.5;
  let v = max(0.5 - vec4f(dot(p, p), dot(p1, p1), dot(p2, p2), dot(p3, p3)), vec4f(0.0));
  let d = vec4f(dot(p, hash33(i)), dot(p1, hash33(i + i1)), dot(p2, hash33(i + i2)), dot(p3, hash33(i + 1.0)));
  return clamp(dot(d, v * v * v * 8.0) * 1.732 + 0.5, 0.0, 1.0);
}

// The terrain: drifting noise, tapered toward the edges, plus its terraces.
fn func(p: vec2f) -> f32 {
  var n = tetra_noise(vec3f(p * 4.0 * u.scale, 0.0) - vec3f(0.0, 0.25, 0.5) * u.time);
  let taper = 0.1 + dot(p, p * vec2f(0.35, 1.0));
  n = max(n - taper, 0.0) / max(1.0 - taper, 0.0001);
  ns = n;
  let levels = clamp(u.levels, 2.0, 16.0);
  return n * 0.25 + clamp(s_floor(n * (levels - 0.001)) / (levels - 1.0), 0.0, 1.0) * 0.75;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let frag = vec2f(pos.x, u.resolution.y - pos.y);
  let p = (frag - 0.5 * u.resolution) / u.resolution.y;

  let f = func(p);
  let ssd = ns;

  // Finite differences 1.5 CSS pixels apart, for the emboss.
  let e = vec2f(1.5 * u.pixel_ratio / u.resolution.y, 0.0);
  let fxl = func(p + e.xy);
  let fxr = func(p - e.xy);
  let fyt = func(p + e.yx);
  let fyb = func(p - e.yx);

  var col = pow(min(vec3f(1.5, 1.0, 1.0) * (f * 0.7 + ssd * 0.35), vec3f(1.0)), vec3f(1.0, 2.0, 10.0) * 2.0) + 0.01;
  col = rot_hue(col, -0.25 + 6.2831853 * u.hue + 0.4 * length(p));
  col *= max(1.0 - (abs(fxl - fxr) + abs(fyt - fyb)) * 5.0 * clamp(u.emboss, 0.0, 2.0), 0.0);

  // The highlight rim, on the terraces' lit side.
  let fxl2 = func(p + e.xy * 1.5);
  let fyt2 = func(p + e.yx * 1.5);
  col += u.line * (max(f - fyt2, 0.0) + max(f - fxl2, 0.0)) * ssd * 10.0;
  return vec4f(sqrt(clamp(col, vec3f(0.0), vec3f(1.0))), 1.0);
}
`;

/**
 * A terraced topographic map on WebGPU, after Shane: drifting noise cut into
 * flat plateaus from maroon through orange to yellow summits, each edge
 * embossed with a shadow and a thin pale-blue highlight, on near-black. It
 * runs only while it's on screen and holds a still frame with reduced
 * motion; without WebGPU it shows a CSS heat map with contour rings.
 */
export const SmoothNoiseContoursShader = (
  props: SmoothNoiseContoursShaderProps
) => {
  const {
    emboss = 1,
    hue = 0,
    levels = 9,
    lineColor = "#80b3ff",
    scale = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{ line: lineColor }}
      data-slot="smooth-noise-contours-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={2.5}
      uniforms={{ emboss, hue, levels, scale }}
      {...rest}
    />
  );
};

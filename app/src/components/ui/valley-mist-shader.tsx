import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface ValleyMistShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The farthest ridges, which the nearer ones darken from. Any CSS color. @default "#b9c4c2" */
  farColor?: string;
  /** Where the farthest ridges sit, from 0.2 to 0.7 of the height: the sky fills the rest. @default 0.45 */
  height?: number;
  /** How thick the mist lies in the valleys, from 0 (clear air) to 2 (only the ridgelines show). @default 1 */
  intensity?: number;
  /** How many ridges recede into the distance, from 3 to 8. @default 6 */
  layers?: number;
  /** The mist in the valleys. Any CSS color. @default "#eef1ee" */
  mistColor?: string;
  /** The nearest ridge, at the bottom. Any CSS color. @default "#2f3b3a" */
  nearColor?: string;
  /** The sky above the ridges. Any CSS color. @default "#f4f1ea" */
  skyColor?: string;
  /** The low sun behind the ridges and its glow on the mist. Any CSS color. @default "#fff4e0" */
  sunColor?: string;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "linear-gradient(var(--shader-sky,#f4f1ea) 45%,color-mix(in oklab,var(--shader-far,#b9c4c2),var(--shader-mist,#eef1ee)) 52%,var(--shader-far,#b9c4c2) 60%,color-mix(in oklab,var(--shader-far,#b9c4c2),var(--shader-near,#2f3b3a) 40%) 70%,color-mix(in oklab,var(--shader-far,#b9c4c2),var(--shader-near,#2f3b3a) 75%) 82%,var(--shader-near,#2f3b3a))";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  intensity: f32,
  layers: f32,
  height: f32,
  near: vec3f,
  far: vec3f,
  mist: vec3f,
  sky: vec3f,
  sun: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

// lowbias32 by Chris Wellons, public domain.
fn hash_u(x0: u32) -> u32 {
  var x = x0;
  x ^= x >> 16u; x *= 0x7feb352du;
  x ^= x >> 15u; x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}
fn hash11(x: f32) -> f32 {
  return f32(hash_u(bitcast<u32>(i32(floor(x))))) / 4294967295.0;
}
fn hash21(p: vec2f) -> f32 {
  let c = bitcast<vec2u>(vec2i(floor(p)));
  return f32(hash_u(c.x ^ hash_u(c.y))) / 4294967295.0;
}

// 1D gradient noise, about -1 to 1.
fn noise1(x: f32) -> f32 {
  let i = floor(x);
  let f = x - i;
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix((hash11(i) * 2.0 - 1.0) * f, (hash11(i + 1.0) * 2.0 - 1.0) * (f - 1.0), w) * 2.0;
}

// A ridgeline: a sharp-peaked first octave, then softer detail.
fn ridge(x: f32) -> f32 {
  var v = 0.8 - abs(noise1(x)) * 1.2;
  var q = x * 2.1 + 13.7;
  var a = 0.35;
  for (var o = 0; o < 3; o++) {
    v += a * noise1(q);
    q = q * 2.07 + 7.3;
    a *= 0.45;
  }
  return v;
}

fn noise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let w = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

fn fbm2(q: vec2f) -> f32 {
  var p = q;
  var v = 0.0;
  var a = 0.5;
  for (var o = 0; o < 3; o++) {
    v += a * noise2(p);
    p = vec2f(p.x * 1.6 - p.y * 1.2, p.x * 1.2 + p.y * 1.6) + 3.1;
    a *= 0.5;
  }
  return v / 0.875;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let res = u.resolution;
  let uv = vec2f(pos.x, res.y - pos.y) / res.y;
  let aspect = res.x / res.y;
  let px = 1.0 / res.y;
  let t = u.time;
  let top = clamp(u.height, 0.2, 0.7);
  let n = i32(clamp(round(u.layers), 3.0, 8.0));

  // The sky: a haze toward the ridges and a low, pale sun on the right.
  let sun_at = vec2f(aspect * 0.7, top + 0.12);
  let sd = length(uv - sun_at);
  let glow = exp(-sd * 6.0);
  var sky = mix(u.sky, u.mist, (1.0 - smoothstep(top, top + 0.35, uv.y)) * 0.6);
  sky = mix(sky, u.sun, glow * 0.55 + (1.0 - smoothstep(0.035, 0.045, sd)) * 0.7);
  let mist = mix(u.mist, u.sun, glow * 0.6);

  // Front to back: each ridge covers what's behind, antialiased.
  var col = vec3f(0.0);
  var cover = 0.0;
  for (var j = 0; j < 8; j++) {
    if (j >= n || cover > 0.995) {
      break;
    }
    let d = 1.0 - f32(j) / f32(n - 1);
    let base = mix(top, 0.16 * top / 0.45, d);
    let amp = mix(0.035, 0.11, d);
    let freq = mix(6.0, 1.5, d);
    let seed = f32(n - j) * 41.3;
    let h = base + amp * ridge(uv.x * freq + t * mix(0.02, 0.08, d) + seed);
    // Farther ridges get softer edges, as through haze.
    let c = clamp((h - uv.y) / (px * mix(2.5, 1.0, d)) + 0.5, 0.0, 1.0);
    if (c > 0.0) {
      // Darkest at the ridgeline, fading down into mist that pools low.
      let ink = mix(u.far, u.near, pow(max(d, 0.001), 1.3));
      let fade = 1.0 - exp(-(h - uv.y) / mix(0.022, 0.07, d));
      let pool = exp(-max(uv.y - base + amp * 0.5, 0.0) / 0.03);
      let drift = vec2f(uv.x * 1.8 - t * mix(0.03, 0.05, d) + seed, uv.y * 13.0);
      let m = fbm2(drift) * 0.6 + fbm2(drift * 1.7 + vec2f(t * 0.05, 5.0)) * 0.4;
      let thick = (fade * 0.75 + pool * 0.5) * mix(1.0, 0.4, d * d);
      let fog = clamp(u.intensity * thick * smoothstep(0.2, 0.75, m) * 1.25, 0.0, 1.0);
      col += (1.0 - cover) * c * mix(ink, mist, fog);
      cover += (1.0 - cover) * c;
    }
  }
  col += (1.0 - cover) * sky;
  // A whisper of static grain against banding.
  col += (hash21(pos.xy) - 0.5) / 255.0;
  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * An ink-wash valley on WebGPU: mountain ridges recede in layers, each
 * paler than the one in front, while mist pools in the valleys between them
 * and drifts slowly sideways, thickening and thinning, under a pale low sun.
 * It runs only while it's on screen and holds a still frame with reduced
 * motion; without WebGPU it shows a gradient of the same ridges.
 */
export const ValleyMistShader = (props: ValleyMistShaderProps) => {
  const {
    farColor = "#b9c4c2",
    height = 0.45,
    intensity = 1,
    layers = 6,
    mistColor = "#eef1ee",
    nearColor = "#2f3b3a",
    skyColor = "#f4f1ea",
    sunColor = "#fff4e0",
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{
        far: farColor,
        mist: mistColor,
        near: nearColor,
        sky: skyColor,
        sun: sunColor,
      }}
      data-slot="valley-mist-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={4}
      uniforms={{ height, intensity, layers }}
      {...rest}
    />
  );
};

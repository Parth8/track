import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface FlutedGlassShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The direction of the ribs in degrees, from -90 to 90: 0 is vertical, 90 horizontal. @default 0 */
  angle?: number;
  /** The ground behind the colour. Any CSS colour. @default "#120f1a" */
  backgroundColor?: string;
  /** The three colour fields behind the glass, any CSS colours; fewer repeat. @default ["#ff6a3d", "#7c5cff", "#ffc48a"] */
  colors?: string[];
  /** The rainbow split at each rib's edges, from 0 (none) to 1. @default 0.25 */
  dispersion?: number;
  /** A frosted grain in the glass, from 0 (clear) to 1. @default 0.2 */
  frost?: number;
  /** Colour saturation, from 0 (grey) to 2 (vivid). @default 1 */
  intensity?: number;
  /** How strongly each rib squeezes and mirrors the colour, from 0 (flat) to 2. @default 1 */
  refraction?: number;
  /** How many ribs fit across the box, from 8 to 96. @default 32 */
  ribs?: number;
}

const COLORS = ["#ff6a3d", "#7c5cff", "#ffc48a"];

/** The three colour fields, repeated when fewer are given. */
const fieldsOf = (colors: string[]) => ({
  color_1: colors[0] ?? COLORS[0],
  color_2: colors[1 % colors.length] ?? COLORS[1],
  color_3: colors[2 % colors.length] ?? COLORS[2],
});

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "repeating-linear-gradient(90deg,#ffffff14 0 1px,#0000002e 1px 3px,transparent 3px 3.1%), radial-gradient(45% 60% at 30% 45%,var(--shader-color-1,#ff6a3d),transparent 70%), radial-gradient(40% 55% at 70% 55%,var(--shader-color-2,#7c5cff),transparent 70%), radial-gradient(30% 35% at 52% 20%,color-mix(in srgb,var(--shader-color-3,#ffc48a) 67%,transparent),transparent 70%), linear-gradient(var(--shader-background,#120f1a),var(--shader-background,#120f1a))";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  intensity: f32,
  ribs: f32,
  angle: f32,
  refraction: f32,
  dispersion: f32,
  frost: f32,
  background: vec3f,
  color_1: vec3f,
  color_2: vec3f,
  color_3: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

fn hash_u(x0: u32) -> u32 {
  var x = x0;
  x ^= x >> 16u; x *= 0x7feb352du;
  x ^= x >> 15u; x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

fn to_linear(c: vec3f) -> vec3f {
  return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
}

fn to_srgb(c: vec3f) -> vec3f {
  let x = max(c, vec3f(0.0));
  return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308));
}

// OKLab (Bjorn Ottosson's published matrices), from and to linear sRGB.
fn oklab(c: vec3f) -> vec3f {
  let lms = mat3x3f(
    0.4122214708, 0.2119034982, 0.0883024619,
    0.5363325363, 0.6806995451, 0.2817188376,
    0.0514459929, 0.1073969566, 0.6299787005) * to_linear(c);
  return mat3x3f(
    0.2104542553, 1.9779984951, 0.0259040371,
    0.7936177850, -2.4285922050, 0.7827717662,
    -0.0040720468, 0.4505937099, -0.8086757660) * pow(max(lms, vec3f(0.0)), vec3f(1.0 / 3.0));
}

fn linear_of(lab: vec3f) -> vec3f {
  let lms = mat3x3f(
    1.0, 1.0, 1.0,
    0.3963377774, -0.1055613458, -0.0894841775,
    0.2158037573, -0.0638541728, -1.2914855480) * lab;
  return mat3x3f(
    4.0767416621, -1.2684380046, -0.0041960863,
    -3.3077115913, 2.6097574011, -0.7034186147,
    0.2309699292, -0.3413193965, 1.7076147010) * (lms * lms * lms);
}

var<private> ground: vec3f;
var<private> ink: array<vec3f, 3>;
var<private> spot: array<vec3f, 3>;

// The colour behind the glass at q (scene units), in OKLab: three soft
// fields blended by weight over the ground.
fn field(q: vec2f) -> vec3f {
  var sum = vec3f(0.0);
  var total = 0.0;
  for (var i = 0; i < 3; i++) {
    let d = q - spot[i].xy;
    let w = exp(-dot(d, d) / (spot[i].z * spot[i].z));
    sum += ink[i] * w;
    total += w;
  }
  return mix(ground, sum / max(total, 1e-4), 1.0 - exp(-1.6 * total));
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let res = u.resolution;
  let half = vec2f(0.5 * res.x / res.y, 0.5);
  let t = u.time;
  ground = oklab(u.background);
  ink = array<vec3f, 3>(oklab(u.color_1), oklab(u.color_2), oklab(u.color_3));
  spot = array<vec3f, 3>(
    vec3f(half.x * (-0.4 + 0.18 * sin(0.21 * t)), 0.05 + 0.12 * sin(0.17 * t + 1.0), 0.3),
    vec3f(half.x * (0.38 + 0.16 * sin(0.18 * t + 2.0)), -0.06 + 0.14 * cos(0.15 * t), 0.28),
    vec3f(half.x * (0.04 + 0.28 * sin(0.13 * t + 4.0)), 0.26 + 0.08 * sin(0.23 * t), 0.22));

  // Ribs across dir: u runs from -1 to 1 over each, a cylinder lens that
  // squeezes the colour beneath it and flips it toward its edges.
  let a = radians(u.angle);
  let dir = vec2f(cos(a), sin(a));
  let width = (abs(res.x * dir.x) + abs(res.y * dir.y)) / max(u.ribs, 1.0);
  let r = fract(dot(pos.xy - 0.5 * res, dir) / width) * 2.0 - 1.0;
  let bend = -u.refraction * width * 3.5 * r * abs(r);

  // Frost: three taps jittered per pixel, averaged; dispersion: red bends
  // least and blue most.
  let cell = bitcast<vec2u>(vec2i(floor(pos.xy)));
  let seed = hash_u(cell.x ^ hash_u(cell.y));
  let spread = 1.0 + vec3f(-0.18, 0.0, 0.18) * u.dispersion;
  var lab = array<vec3f, 3>(vec3f(0.0), vec3f(0.0), vec3f(0.0));
  for (var k = 0u; k < 3u; k++) {
    let j = vec2f(f32(hash_u(seed + k) >> 8u), f32(hash_u(seed + k + 7u) >> 8u)) / 16777216.0 - 0.5;
    let jitter = dir * j.x * width * 0.5 + vec2f(-dir.y, dir.x) * j.y * width * 0.8;
    for (var c = 0; c < 3; c++) {
      let s = pos.xy + dir * bend * spread[c] + jitter * u.frost;
      lab[c] += field(vec2f(s.x - 0.5 * res.x, 0.5 * res.y - s.y) / res.y) / 3.0;
    }
  }
  let sat = vec3f(1.0, u.intensity, u.intensity);
  var col = vec3f(linear_of(lab[0] * sat).r, linear_of(lab[1] * sat).g, linear_of(lab[2] * sat).b);

  // The glass: a soft shade across each rib, a groove between ribs and a
  // thin highlight near each rib's leading edge.
  let groove = smoothstep(0.72, 1.0, abs(r)) * (0.75 + 0.25 * r);
  col *= (1.0 - 0.1 * r + 0.12 * (1.0 - r * r)) * (1.0 - 0.45 * groove);
  col = mix(col, vec3f(1.0), 0.09 * exp(-pow((r + 0.7) / 0.07, 2.0))) + 0.012 * (1.0 - groove);
  return vec4f(clamp(to_srgb(col), vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * Reeded glass on WebGPU: three soft colour fields drift behind a panel of
 * glass ribs, and each rib squeezes and mirrors the colour beneath it, with
 * a groove shadow and a thin highlight. It runs only while it's on screen
 * and holds a still frame with reduced motion; without WebGPU it shows the
 * same colours behind a CSS rib pattern.
 */
export const FlutedGlassShader = (props: FlutedGlassShaderProps) => {
  const {
    angle = 0,
    backgroundColor = "#120f1a",
    colors = COLORS,
    dispersion = 0.25,
    frost = 0.2,
    intensity = 1,
    refraction = 1,
    ribs = 32,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{ background: backgroundColor, ...fieldsOf(colors) }}
      data-slot="fluted-glass-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={2}
      uniforms={{ angle, dispersion, frost, intensity, refraction, ribs }}
      {...rest}
    />
  );
};

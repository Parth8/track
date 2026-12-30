import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface MatrixShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** How bright the rain is, from 0 (off) to 2. @default 1 */
  brightness?: number;
  /** The rain's colour; the trails fade from it to a deeper shade of it. Any CSS colour. @default "#33ff33" */
  color?: string;
  /** How many columns of rain fit across the box, from 5 to 80. @default 20 */
  columns?: number;
  /** The leading block at the foot of each trail. Any CSS colour. @default "#ccffcc" */
  headColor?: string;
  /** Animation speed, capped at 1.5 so the rain stays well under three flashes a second. @default 1 */
  speed?: number;
  /** The share of blocks that switch on and off as the rain falls, from 0 (none: a fixed pattern) to 1 (all). @default 1 */
  variation?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "linear-gradient(90deg,#0009 0 5%,transparent 5% 10%,#000c 10% 15%,#010801 15% 20%,transparent 20% 25%,#0007 25% 30%,transparent 30% 40%,#000b 40% 45%,transparent 45% 55%,#010801 55% 60%,#0008 60% 65%,transparent 65% 75%,#000c 75% 80%,transparent 80% 85%,#010801 85% 90%,#0006 90% 95%,transparent 95%), repeating-linear-gradient(90deg,#000 0 0.5%,transparent 0.5% 5%), repeating-linear-gradient(180deg,transparent 0 14px,#000 14px 15px), repeating-linear-gradient(180deg,#010801 0,color-mix(in srgb,var(--shader-color,#33ff33) 30%,black) 90px,var(--shader-color,#33ff33) 210px,var(--shader-head,#ccffcc) 222px,#010801 225px)";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  pixel_ratio: f32,
  columns: f32,
  brightness: f32,
  variation: f32,
  color: vec3f,
  head: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

const ROW = 15.0;   // block height, CSS px
const TRAIL = 15.0; // rows from one head to the next

fn modf_(x: f32, y: f32) -> f32 {
  return x - y * floor(x / y);
}

// lowbias32 by Chris Wellons, public domain: https://github.com/skeeto/hash-prospector
fn hash_u(x0: u32) -> u32 {
  var x = x0;
  x ^= x >> 16u; x *= 0x7feb352du;
  x ^= x >> 15u; x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

// A random number in 0-1 for whole numbers a, b and a salt.
fn rand(a: f32, b: f32, salt: u32) -> f32 {
  let c = bitcast<vec2u>(vec2i(floor(vec2f(a, b))));
  return f32(hash_u(c.x ^ hash_u(c.y ^ hash_u(salt)))) / 4294967295.0;
}

// Whether a column is raining at epoch e of its 10-second cycle.
fn raining(col: f32, e: f32) -> f32 {
  return step(0.1, rand(col, e, 5u));
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let t = u.time;
  let col = floor(pos.x / u.resolution.x * clamp(u.columns, 5.0, 80.0));
  let row = floor(pos.y / (ROW * u.pixel_ratio)); // from the top

  // Each column's head falls at its own pace, 3 to 7 rows a second, and a
  // block's distance above it (in rows) sets its place in the trail.
  let fall = t * (3.0 + 4.0 * rand(col, 0.0, 1u)) + TRAIL * rand(col, 0.0, 2u);
  let d = modf_(fall - row, TRAIL);
  let fade = 1.0 - smoothstep(0.0, TRAIL, d);
  let lead = 1.0 - smoothstep(0.0, 2.0, d);

  // The blocks stay put and each re-rolls once a second at its own moment,
  // so no two switch together. variation picks how many re-roll at all.
  let flicker = step(rand(col, row, 3u), u.variation);
  let epoch = bitcast<u32>(i32(floor(t + rand(col, row, 4u)) * flicker));
  // Half the columns are dense, half sparse.
  let density = select(0.3, 0.72, rand(col, 0.0, 7u) > 0.5);
  let on = step(rand(col, row, epoch * 16u + 6u), density);

  // Columns go dark and come back every 10 s, each on its own clock, fading
  // over a second.
  let cycle = t / 10.0 + 10.0 * rand(col, 0.0, 8u);
  let e = floor(cycle);
  let shown = mix(raining(col, e - 1.0), raining(col, e), smoothstep(0.0, 0.1, fract(cycle)));

  // The deep shade is the colour with its grey taken out.
  let dark = (u.color - min(u.color.r, min(u.color.g, u.color.b))) * 0.875;
  var rgb = mix(mix(dark, u.color, fade), u.head, lead);
  rgb *= on * fade * shown * u.brightness;
  rgb *= 1.0 + 0.04 * sin((u.resolution.y - pos.y) / u.pixel_ratio * 2.0);
  rgb += dark * (0.02 / 0.7);
  return vec4f(clamp(rgb, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * Digital rain on WebGPU: columns of green blocks on black, a pale head at
 * the foot of each trail falling at its own pace and lighting the blocks
 * it passes, which fade to deep green behind it. Blocks switch on and off
 * one at a time, never together, and `speed` is capped at 1.5. It runs
 * only while it's on screen and holds a still frame with reduced motion; without WebGPU it shows a CSS
 * gradient of the same columns.
 */
export const MatrixShader = (props: MatrixShaderProps) => {
  const {
    brightness = 1,
    color = "#33ff33",
    columns = 20,
    headColor = "#ccffcc",
    speed = 1,
    variation = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{ color, head: headColor }}
      data-slot="matrix-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      speed={Math.min(speed, 1.5)}
      still={2.5}
      uniforms={{ brightness, columns, variation }}
      {...rest}
    />
  );
};

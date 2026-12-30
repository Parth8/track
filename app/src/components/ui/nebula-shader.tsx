import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface NebulaShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The clouds' tint: the dense parts take it brighter, the gaps darker. Any CSS colour. @default "#b38099" */
  cloudColor?: string;
  /** How much of the frame the clouds fill, from 0.2 (thin wisps on black) to 1.8 (a bright, even haze). @default 1 */
  density?: number;
  /** The glow mixed into the densest clouds. Any CSS colour. @default "#cc4db3" */
  highlightColor?: string;
  /** The size of the clouds, from 0.5 (large, soft billows) to 2 (small, busy ones). @default 1 */
  scale?: number;
  /** How bright the stars are, from 0 (none) to 2; their number is fixed. @default 1 */
  stars?: number;
}

/** The look before the first frame and without WebGPU: follows `cloudColor`. */
const STILL =
  "radial-gradient(35% 45% at 25% 30%,color-mix(in srgb,var(--shader-cloud,#b38099) 62%,black),transparent 70%), radial-gradient(30% 40% at 70% 75%,color-mix(in srgb,var(--shader-cloud,#b38099) 60%,black),transparent 70%), radial-gradient(30% 35% at 85% 20%,color-mix(in srgb,var(--shader-cloud,#b38099) 55%,black),transparent 70%), linear-gradient(color-mix(in srgb,var(--shader-cloud,#b38099) 34%,black),color-mix(in srgb,var(--shader-cloud,#b38099) 34%,black))";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  pixel_ratio: f32,
  density: f32,
  scale: f32,
  stars: f32,
  cloud: vec3f,
  highlight: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn value_noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let w = f * f * (3.0 - 2.0 * f);
  let a = hash(i);
  let b = hash(i + vec2f(1.0, 0.0));
  let c = hash(i + vec2f(0.0, 1.0));
  let d = hash(i + vec2f(1.0, 1.0));
  return mix(a, b, w.x) + (c - a) * w.y * (1.0 - w.x) + (d - b) * w.x * w.y;
}

fn fbm(p: vec2f) -> f32 {
  var value = 0.0;
  var amplitude = 0.5;
  var frequency = 1.0;
  for (var i = 0; i < 6; i++) {
    value += amplitude * value_noise(p * frequency);
    amplitude *= 0.5;
    frequency *= 2.0;
  }
  return value;
}

// One star in 20 cells of a 200-per-unit grid, twinkling on its own phase.
fn star_layer(p: vec2f) -> f32 {
  let grid = floor(p * 200.0);
  let lit = hash(grid);
  if (lit < 0.95) {
    return 0.0;
  }
  let center = vec2f(hash(grid + vec2f(1.0)), hash(grid + vec2f(2.0)));
  let dist = length(fract(p * 200.0) - center);
  let twinkle = sin(u.time * 3.0 + hash(grid + vec2f(3.0)) * 6.2832) * 0.5 + 0.5;
  return (1.0 - smoothstep(0.0, 0.1, dist)) * twinkle;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let frag = vec2f(pos.x, u.resolution.y - pos.y);
  let uv = (2.0 * frag - u.resolution) / u.resolution.y;
  let time = u.time * 0.1;

  let cloud_uv = (uv + vec2f(time * 0.3, time * 0.2)) * u.scale;
  let cloud1 = fbm(cloud_uv * 2.0);
  let cloud2 = fbm(cloud_uv * 4.0 + vec2f(1000.0));
  let cloud3 = fbm(cloud_uv * 8.0 + vec2f(2000.0));
  let clouds = pow(cloud1 * 0.5 + cloud2 * 0.3 + cloud3 * 0.2, max(2.0 - u.density, 0.1));

  var nebula = mix(u.cloud * 0.3, u.cloud * 1.2, clouds);
  nebula = mix(nebula, u.highlight, clouds * clouds * 0.3);

  // Stars are sampled at the CSS pixel's centre, so they stay one CSS pixel
  // wide at any screen ratio, as on a 1x canvas.
  let css = (floor(pos.xy / u.pixel_ratio) + 0.5) * u.pixel_ratio;
  let star_uv = (2.0 * vec2f(css.x, u.resolution.y - css.y) - u.resolution) / u.resolution.y;
  let star_field = (star_layer(star_uv) + star_layer(star_uv * 0.5) * 0.8) * u.stars;

  var color = nebula * clouds + vec3f(1.0, 0.9, 0.8) * star_field;
  color += u.cloud * exp(-length(uv) * 0.8) * 0.1;
  color *= sin(time * 0.5) * 0.1 + 0.9;
  color = pow(max(color, vec3f(0.0)), vec3f(0.8));
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * A nebula on WebGPU: soft fractal clouds in dusty mauve fill the frame and
 * drift slowly, breathing in brightness over about two minutes, with fine
 * stars twinkling in front. It runs only while it's on screen and holds a
 * still frame with reduced motion; without WebGPU it shows a soft gradient
 * of the same tint.
 */
export const NebulaShader = (props: NebulaShaderProps) => {
  const {
    cloudColor = "#b38099",
    density = 1,
    highlightColor = "#cc4db3",
    scale = 1,
    stars = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{ cloud: cloudColor, highlight: highlightColor }}
      data-slot="nebula-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={2.5}
      uniforms={{ density, scale, stars }}
      {...rest}
    />
  );
};

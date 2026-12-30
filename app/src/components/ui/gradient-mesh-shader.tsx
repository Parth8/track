import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface GradientMeshShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** How fast the colours cycle round the spectrum, on top of `speed`: 0 holds them, 3 is three times faster. @default 1 */
  colorSpeed?: number;
  /** Contrast, from 0.5 (flat) to 1.5 (punchy). @default 1 */
  contrast?: number;
  /** Colour saturation, from 0 (grey) to 1.5 (vivid). @default 1 */
  saturation?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "radial-gradient(40% 45% at 60% 55%,#ff10f0,transparent 75%), radial-gradient(35% 40% at 5% 80%,#7cff10,transparent 75%), radial-gradient(35% 35% at 80% 5%,#2a55ff,transparent 75%), radial-gradient(30% 30% at 100% 100%,#3a0028,transparent 75%), linear-gradient(135deg,#4a5a4a,#7a2ae0 40%,#c0108a)";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  saturation: f32,
  contrast: f32,
  colorSpeed: f32,
}
@group(0) @binding(0) var<uniform> u: Params;

// A sine hash of a lattice point, wrapped every 256 cells so it keeps its
// precision as time grows.
fn hash(q: vec2f) -> f32 {
  let p = q - 256.0 * floor(q / 256.0);
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  let a = hash(i);
  let b = hash(i + vec2f(1.0, 0.0));
  let c = hash(i + vec2f(0.0, 1.0));
  let d = hash(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

fn fbm(p: vec2f) -> f32 {
  var value = 0.0;
  var amplitude = 0.5;
  var frequency = 1.0;
  for (var i = 0; i < 4; i++) {
    value += amplitude * noise(p * frequency);
    amplitude *= 0.5;
    frequency *= 2.0;
  }
  return value;
}

// A cosine palette through the spectrum (Inigo Quilez's form).
fn palette(t: f32) -> vec3f {
  return 0.2 + 0.8 * cos(6.28318 * (t + vec3f(0.0, 0.33, 0.67)));
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = vec2f(pos.x, u.resolution.y - pos.y) / u.resolution;
  let t = u.time;

  // Six lights on golden-angle orbits with breathing radii, summed with an
  // inverse-square falloff, each a step further round the palette.
  var color = vec3f(0.0);
  for (var i = 0; i < 6; i++) {
    let fi = f32(i);
    let angle = fi * 2.39996 + t * 0.5;
    let radius = 0.3 + 0.4 * sin(t * 0.3 + fi);
    let light = 0.5 + radius * vec2f(cos(angle), sin(angle));
    let d = distance(uv, light);
    color += palette(fi / 6.0 + t * u.colorSpeed * 0.1) / (1.0 + d * d * 8.0);
  }

  // A faint noise grain, a lift toward the centre and slow tints.
  color += fbm(uv * 3.0 + t * 0.5) * 0.1;
  color *= 0.8 + (1.0 - smoothstep(0.0, 1.0, distance(uv, vec2f(0.5)))) * 0.4;
  color += vec3f(
    sin(uv.x * 3.14159 + t) * 0.1,
    cos(uv.y * 3.14159 + t * 1.3) * 0.1,
    sin(t * 0.7) * 0.05
  );

  color = mix(vec3f(dot(color, vec3f(0.299, 0.587, 0.114))), color, u.saturation);
  color = (color - 0.5) * u.contrast + 0.5;
  color *= 1.0 + sin(t * 2.0) * 0.05;
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * A mesh gradient on WebGPU: six soft lights orbit the centre and blend
 * into one saturated field, while their colours cycle round the spectrum
 * and the whole field breathes gently. It runs only while it's on screen
 * and holds a still frame with reduced motion; without WebGPU it shows a
 * CSS mesh of the same colours.
 */
export const GradientMeshShader = (props: GradientMeshShaderProps) => {
  const {
    colorSpeed = 1,
    contrast = 1,
    saturation = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      data-slot="gradient-mesh-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={7.5}
      uniforms={{ colorSpeed, contrast, saturation }}
      {...rest}
    />
  );
};

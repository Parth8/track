import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface AuroraShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** How wide the bands sweep: higher packs more, finer folds. @default 1 */
  frequency?: number;
  /** The light's brightness. @default 1 */
  intensity?: number;
  /** How tightly the light hugs the middle: higher is a thinner band. @default 1 */
  stretch?: number;
  /** Colour saturation: 0 is grey, 2 is vivid. @default 1 */
  vibrancy?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "radial-gradient(120% 45% at 50% 45%,oklch(0.42 0.16 330/0.55),transparent 70%), radial-gradient(90% 30% at 40% 58%,oklch(0.45 0.17 265/0.6),transparent 70%), linear-gradient(black,black)";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  pointer: vec2f,
  time: f32,
  intensity: f32,
  vibrancy: f32,
  frequency: f32,
  stretch: f32,
}
@group(0) @binding(0) var<uniform> u: Params;

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn smooth_noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let w = f * f * (3.0 - 2.0 * f);
  let a = hash(i);
  let b = hash(i + vec2f(1.0, 0.0));
  let c = hash(i + vec2f(0.0, 1.0));
  let d = hash(i + vec2f(1.0, 1.0));
  return mix(a, b, w.x) + (c - a) * w.y * (1.0 - w.x) + (d - b) * w.x * w.y;
}

fn fbm(q: vec2f) -> f32 {
  var p = q;
  var value = 0.0;
  var amplitude = 0.5;
  for (var i = 0; i < 4; i++) {
    value += amplitude * smooth_noise(p);
    p *= 2.0;
    amplitude *= 0.5;
  }
  return value;
}

// A band between lo and hi that fades out above hi.
fn band(lo: f32, mid: f32, hi: f32, top: f32, y: f32) -> f32 {
  return smoothstep(lo, mid, y) * (1.0 - smoothstep(hi, top, y));
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = vec2f(pos.x, u.resolution.y - pos.y) / u.resolution;
  let t = u.time;
  let vertical = pow(max(1.0 - abs(uv.y - 0.5) * 2.0, 0.0), u.stretch);
  let flow = vec2f(uv.x + t * 0.1, uv.y) * u.frequency;
  let y = uv.y + sin(uv.x * 8.0 + t * 2.0) * 0.1 + sin(uv.x * 12.0 + t * 1.5) * 0.05;

  let a1 = fbm(flow * 3.0 + vec2f(t * 0.2, 0.0)) * band(0.3, 0.7, 0.6, 0.8, y);
  let a2 = fbm(flow * 2.0 + vec2f(t * 0.15, 1000.0)) * band(0.4, 0.6, 0.5, 0.7, y);
  let a3 = fbm(flow * 4.0 + vec2f(t * 0.25, 2000.0)) * band(0.35, 0.65, 0.55, 0.75, y);
  let light = (a1 * 0.6 + a2 * 0.8 + a3 * 0.4) * vertical * u.intensity;

  var color = mix(vec3f(0.0, 0.8, 0.4), vec3f(0.2, 0.4, 1.0), smoothstep(0.2, 0.4, uv.y));
  color = mix(color, vec3f(0.8, 0.2, 0.8), smoothstep(0.4, 0.6, uv.y));
  color = mix(color, vec3f(0.0, 1.0, 0.8), smoothstep(0.6, 0.8, uv.y));
  color = mix(vec3f(dot(color, vec3f(0.299, 0.587, 0.114))), color, u.vibrancy);
  color *= light;
  color += color * exp(-abs(uv.y - 0.5) * 8.0) * 0.1;
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * Northern lights on WebGPU: three layers of fractal noise drift sideways in
 * green, blue and violet bands that sway on two sine waves, on black. It
 * runs only while it's on screen and holds a still frame with reduced
 * motion; without WebGPU it shows a soft gradient of the same colours.
 */
export const AuroraShader = (props: AuroraShaderProps) => {
  const {
    frequency = 1,
    intensity = 1,
    stretch = 1,
    vibrancy = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      data-slot="aurora-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={2.5}
      uniforms={{ frequency, intensity, stretch, vibrancy }}
      {...rest}
    />
  );
};

import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface RippleShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The ripples' color, from the dark background to the bright crests. Any CSS color. @default "#3399ff" */
  color?: string;
  /** How close the rings are, from 0.5 (wide) to 2 (tight). @default 1 */
  frequency?: number;
  /** How bright and contrasted the ripples are, from 0 (flat) to 2. @default 1 */
  intensity?: number;
  /** How many sources circle the center, from 1 to 5. @default 3 */
  sources?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "repeating-radial-gradient(circle at 50% 50%,transparent 0 14%,rgb(0 0 0/0.3) 17%,transparent 20%), radial-gradient(circle at 50% 50%,color-mix(in srgb,var(--shader-color,#3399ff),white 45%) 0 1.5%,color-mix(in srgb,var(--shader-color,#3399ff) 85%,black) 4%,color-mix(in srgb,var(--shader-color,#3399ff) 55%,black) 20%,color-mix(in srgb,var(--shader-color,#3399ff) 43%,black) 45%,color-mix(in srgb,var(--shader-color,#3399ff) 26%,black))";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  frequency: f32,
  intensity: f32,
  sources: f32,
  color: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let frag = vec2f(pos.x, u.resolution.y - pos.y);
  let uv = (2.0 * frag - u.resolution) / u.resolution.y;
  let t = u.time;
  let n = clamp(round(u.sources), 1.0, 5.0);

  // Sources on a circle that turns slowly, each sending rings outward that
  // fade with distance.
  var ripple = 0.0;
  for (var i = 0; i < 5; i++) {
    if (f32(i) >= n) {
      break;
    }
    let angle = f32(i) * 6.28318 / n + t * 0.3;
    let d = length(uv - vec2f(cos(angle), sin(angle)) * 0.4);
    ripple += sin(d * 15.0 * u.frequency - t * 4.0) / (1.0 + d * 3.0);
  }

  // A faster, tighter source at the center.
  let center = length(uv);
  ripple += sin(center * 20.0 * u.frequency - t * 5.0) / (1.0 + center * 2.0) * 0.5;
  ripple *= u.intensity;

  // Crests and troughs both light up; the dark lines are where waves cancel.
  var color = u.color * (0.1 + abs(ripple) * 0.8 + ripple * ripple * 0.3);
  color += u.color * exp(-center * 1.5) * 0.2;
  color = pow(color, vec3f(0.8));
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * Ripples spreading from points that circle the center, on WebGPU: where
 * their rings meet they add up into bright lobes or cancel into dark lines,
 * so a flower-like knot turns and reshapes around a glowing dot. It runs
 * only while it's on screen and holds a still frame with reduced motion;
 * without WebGPU it shows a radial gradient in the same color.
 */
export const RippleShader = (props: RippleShaderProps) => {
  const {
    color = "#3399ff",
    frequency = 1,
    intensity = 1,
    sources = 3,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{ color }}
      data-slot="ripple-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={2.5}
      uniforms={{ frequency, intensity, sources }}
      {...rest}
    />
  );
};

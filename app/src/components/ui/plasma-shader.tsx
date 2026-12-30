import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface PlasmaShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** How many colour bands the waves sweep through, from 0.5 (broad blobs) to 3 (tight rainbow rings). @default 1 */
  bands?: number;
  /** How fast the colours turn round the spectrum, on top of `speed`: 0 holds them. @default 1 */
  colorSpeed?: number;
  /** Where on the spectrum the colours start, from 0 to 1 (a full turn). @default 0 */
  hue?: number;
  /** Colour saturation, from 0 (grey) to 1 (full colour). @default 1 */
  saturation?: number;
  /** How fine the pattern is, from 0.5 (a few big blobs) to 3 (many small ones). @default 1 */
  scale?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "radial-gradient(circle at 15% 25%,#9a20f0 0 4%,transparent 9%), radial-gradient(circle at 70% 60%,#f09a20 0 3%,transparent 8%), radial-gradient(circle at 45% 70%,#9a20f0 0 4%,transparent 9%), radial-gradient(circle at 85% 15%,#3a70f0 0 5%,transparent 10%), repeating-radial-gradient(circle at 50% 50%,#50f040 0 30px,#20d0e0 45px,#3a70f0 60px,#20d0e0 75px,#50f040 90px)";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  bands: f32,
  colorSpeed: f32,
  hue: f32,
  saturation: f32,
  scale: f32,
}
@group(0) @binding(0) var<uniform> u: Params;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let frag = vec2f(pos.x, u.resolution.y - pos.y);
  let uv = (2.0 * frag - u.resolution) / u.resolution.y;
  let t = u.time;
  let k = u.scale;

  // Four interfering waves: along the axes, across the diagonals, in rings,
  // and in six spokes round the centre (the pinwheel).
  let axes = sin(uv.x * 10.0 * k + t * 2.0) * cos(uv.y * 8.0 * k + t * 1.5);
  let diagonals = sin((uv.x + uv.y) * 7.0 * k + t * 1.8) * cos((uv.x - uv.y) * 9.0 * k + t * 2.3);
  let rings = sin(length(uv) * 12.0 * k + t * 1.2) * cos(atan2(uv.y, uv.x) * 6.0 + t * 0.8);
  let ripple = sin(uv.x * 15.0 * k + t * 2.5) * cos(uv.y * 12.0 * k + t * 3.1) * 0.3;
  let v = (axes + diagonals + rings + ripple) * 0.25 * u.bands;

  // Three sines 120 degrees apart turn the value into a hue that rotates.
  let phase = v * 3.14159 + t * u.colorSpeed * 0.5 + u.hue * 6.28318;
  var color = sin(phase + vec3f(0.0, 2.094, 4.188)) * 0.5 + 0.5;
  color = mix(vec3f(dot(color, vec3f(0.299, 0.587, 0.114))), color, u.saturation);
  color += exp(-length(uv) * 1.2) * 0.15;
  // Never below 0 into pow, which would give NaN.
  color = pow(max(color, vec3f(0.0)), vec3f(0.9));
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * A demoscene plasma on WebGPU: four waves of sines interfere into a dense
 * field of soft round blobs, with a six-spoke pinwheel at the centre, in
 * full-spectrum colour that rotates through the rainbow. It runs only while
 * it's on screen and holds a still frame with reduced motion; without
 * WebGPU it shows CSS rings in the same colours.
 */
export const PlasmaShader = (props: PlasmaShaderProps) => {
  const {
    bands = 1,
    colorSpeed = 1,
    hue = 0,
    saturation = 1,
    scale = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      data-slot="plasma-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={9.5}
      uniforms={{ bands, colorSpeed, hue, saturation, scale }}
      {...rest}
    />
  );
};

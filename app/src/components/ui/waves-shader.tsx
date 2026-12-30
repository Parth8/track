import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface WavesShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The ground the waves glow on, seen in their troughs. Any CSS color. @default "#b9b4ff" */
  backgroundColor?: string;
  /** How fast the colors cycle, from 0 (fixed) to 3. @default 1 */
  colorSpeed?: number;
  /** The first of the three colors the waves cycle through. Any CSS color. @default "#ff9ad5" */
  fromColor?: string;
  /** How strong the colors and the glow are, from 0 (just the background) to 2. @default 1 */
  intensity?: number;
  /** The last of the three colors. Any CSS color. @default "#ffe58a" */
  toColor?: string;
  /** The middle of the three colors. Any CSS color. @default "#8fe3ff" */
  viaColor?: string;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "linear-gradient(33deg,transparent 22%,rgb(255 255 255/0.5) 27%,transparent 32%,transparent 60%,rgb(255 255 255/0.5) 65%,transparent 70%), radial-gradient(circle at 25% 30%,color-mix(in srgb,var(--shader-from-color,#ff9ad5) 70%,transparent),transparent 45%), radial-gradient(circle at 75% 60%,color-mix(in srgb,var(--shader-via-color,#8fe3ff) 70%,transparent),transparent 45%), radial-gradient(circle at 50% 95%,color-mix(in srgb,var(--shader-to-color,#ffe58a) 70%,transparent),transparent 45%), linear-gradient(var(--shader-background-color,#b9b4ff),var(--shader-background-color,#b9b4ff))";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  colorSpeed: f32,
  intensity: f32,
  background_color: vec3f,
  from_color: vec3f,
  via_color: vec3f,
  to_color: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

const TAU = 6.283185307;

// Three colors around a loop: pure at h = 0, 1/3 and 2/3, blended between.
fn palette(h: f32) -> vec3f {
  let c = 0.5 + 0.5 * cos(TAU * (h - vec3f(0.0, 1.0 / 3.0, 2.0 / 3.0)));
  let w = c * c;
  return (u.from_color * w.x + u.via_color * w.y + u.to_color * w.z) / (w.x + w.y + w.z);
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let frag = vec2f(pos.x, u.resolution.y - pos.y);
  let p = (frag - 0.5 * u.resolution) / u.resolution.y;
  let t = u.time;

  // A gentle warp, so the wave fronts bend and roll instead of sliding.
  let q = p + 0.12 * vec2f(sin(p.y * 2.3 + t * 0.21), sin(p.x * 1.9 - t * 0.17));

  // Broad wave trains rolling across the diagonal, and rings from a
  // drifting center.
  let center = vec2f(0.35 * sin(t * 0.09), 0.2 * cos(t * 0.07));
  let w1 = sin(dot(q, vec2f(2.4, 1.3)) - t * 0.42);
  let w2 = sin(dot(q, vec2f(0.9, 2.3)) - t * 0.31 + 1.7);
  let w3 = sin(dot(q, vec2f(-1.8, 1.2)) + t * 0.23 + 4.0);
  let w4 = sin(length(q - center) * 5.0 - t * 0.5);
  let f = (w1 + 0.8 * w2 + 0.6 * w3 + 0.7 * w4) / 3.1;
  let g = 0.5 + 0.5 * f;

  // The hue follows the waves and drifts with time; the background shows
  // in the troughs.
  let hue = 0.4 * f + 0.15 * (w2 - w3) + t * u.colorSpeed / 24.0;
  let strength = clamp(mix(0.3, 1.0, smoothstep(0.15, 0.85, g)) * u.intensity, 0.0, 1.0);
  var color = mix(u.background_color, palette(hue), strength);

  // Glowing crests: one wave train, bent by the others, lit along its ridges.
  let phase = dot(q, vec2f(0.55, 0.85)) * 10.0 - t * 0.6 + 1.2 * w3 + 0.9 * w4;
  let wave = max(0.5 + 0.5 * sin(phase), 0.0);
  let glow = (pow(wave, 10.0) * 0.55 + pow(wave, 3.0) * 0.12) * min(u.intensity, 1.5);
  color = mix(color, vec3f(1.0), clamp(glow, 0.0, 1.0));
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * Calm, glowing pastel waves on WebGPU: broad wave trains roll across the
 * diagonal and ripple out from a drifting center, tinted by three colors
 * that slowly cycle, with soft light along the crests. It runs only while
 * it's on screen and holds a still frame with reduced motion; without
 * WebGPU it shows a pastel gradient of the same colors.
 */
export const WavesShader = (props: WavesShaderProps) => {
  const {
    backgroundColor = "#b9b4ff",
    colorSpeed = 1,
    fromColor = "#ff9ad5",
    intensity = 1,
    toColor = "#ffe58a",
    viaColor = "#8fe3ff",
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{
        background_color: backgroundColor,
        from_color: fromColor,
        to_color: toColor,
        via_color: viaColor,
      }}
      data-slot="waves-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={2.5}
      uniforms={{ colorSpeed, intensity }}
      {...rest}
    />
  );
};

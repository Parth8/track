import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface OrbGridShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The page behind the orbs and the grid. Any CSS colour. @default "#09090b" */
  backgroundColor?: string;
  /** The grid's square cells, in CSS pixels, from 16 to 96. @default 32 */
  cellSize?: number;
  /** How bright the orbs glow, from 0 (a bare grid) to 2. @default 1 */
  intensity?: number;
  /** The grid's hairlines away from the orbs, and their highlights. Any CSS colour. @default "#ffffff" */
  lineColor?: string;
  /** The first orb, which starts upper left. Any CSS colour. @default "#6366f1" */
  orbAColor?: string;
  /** The second orb, which starts right of centre. Any CSS colour. @default "#ec4899" */
  orbBColor?: string;
  /** The third orb, which starts at the bottom. Any CSS colour. @default "#f59e0b" */
  orbCColor?: string;
  /** How hard the orbs pull the grid in, from 0 (flat) to 2. @default 1 */
  warp?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "repeating-linear-gradient(#ffffff10 0 1px,transparent 1px 32px), repeating-linear-gradient(90deg,#ffffff10 0 1px,transparent 1px 32px), radial-gradient(30% 40% at 25% 35%,color-mix(in srgb,var(--shader-orb-a,#6366f1) 33%,transparent),transparent 70%), radial-gradient(30% 40% at 72% 60%,color-mix(in srgb,var(--shader-orb-b,#ec4899) 33%,transparent),transparent 70%), radial-gradient(25% 35% at 50% 85%,color-mix(in srgb,var(--shader-orb-c,#f59e0b) 27%,transparent),transparent 70%), linear-gradient(var(--shader-background,#09090b),var(--shader-background,#09090b))";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  pointer: vec2f,
  time: f32,
  pixel_ratio: f32,
  pointer_active: f32,
  intensity: f32,
  cell_size: f32,
  warp: f32,
  orb_a: vec3f,
  orb_b: vec3f,
  orb_c: vec3f,
  line: vec3f,
  background: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

fn linear(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

// An orb's centre in pixels: a home spot (0-1 of the box) plus a slow
// Lissajous drift.
fn orb(home: vec2f, freq: vec2f, phase: vec2f) -> vec2f {
  let drift = vec2f(0.13, 0.09) * sin(freq * u.time + phase);
  return (home + drift) * u.resolution;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy;
  let unit = 0.5 * (u.resolution.x + u.resolution.y);
  var centres = array<vec2f, 3>(
    orb(vec2f(0.25, 0.35), vec2f(0.21, 0.17), vec2f(0.0, 1.3)),
    orb(vec2f(0.72, 0.58), vec2f(0.15, 0.23), vec2f(2.1, 0.4)),
    orb(vec2f(0.5, 0.86), vec2f(0.19, 0.13), vec2f(4.0, 2.6)),
  );
  var colours = array<vec3f, 3>(linear(u.orb_a), linear(u.orb_b), linear(u.orb_c));

  // Each orb is a wide Gaussian of light, a tighter one that tints the
  // lines, and a gravity well: the grid is read further out near a well,
  // so its lines pinch toward it.
  let mass = 0.75 * clamp(u.warp, 0.0, 2.0);
  var q = p;
  var light = vec3f(0.0);
  var tint = vec3f(0.0);
  var glow = 0.0;
  for (var i = 0; i < 3; i++) {
    let d = p - centres[i];
    let r2 = dot(d, d) / (unit * unit);
    let g = exp(-r2 / 0.012);
    light += colours[i] * exp(-r2 / 0.035);
    tint += colours[i] * g;
    glow += g;
    q += d * mass * exp(-r2 / 0.02);
  }
  // The pointer, with interactive, is one more small well, while it's over
  // the box.
  let dp = p - u.pointer;
  let near = u.pointer_active * exp(-dot(dp, dp) / (unit * unit * 0.004));
  q += dp * 0.7 * near;

  // Anti-aliased hairlines and their crossings, 1 CSS pixel wide at any
  // cell size, quality and screen.
  let g = (q - 0.5 * u.resolution) / (max(u.cell_size, 4.0) * u.pixel_ratio);
  let fw = max(fwidth(g), vec2f(1e-4));
  let off = abs(fract(g + 0.5) - 0.5) / fw;
  let hw = 0.5 * u.pixel_ratio;
  let lines = clamp(hw + 0.5 - min(off.x, off.y), 0.0, 1.0);
  let crossing = exp(-dot(off, off) / (4.0 * u.pixel_ratio * u.pixel_ratio));

  // Light: the orbs add softly to the page; lines take their colour where
  // one passes beneath, over a faint base hairline.
  let strength = clamp(u.intensity, 0.0, 2.0);
  let white = linear(u.line);
  let sheen = white * 0.1 * min(glow, 1.0);
  var col = linear(u.background) + light * 0.2 * strength;
  col += (white * 0.01 + (tint * 1.2 + sheen) * strength + white * 0.25 * near) * lines;
  col += (tint * 2.0 + sheen * 2.0) * strength * crossing * 0.5;

  let uv = p / u.resolution - 0.5;
  col *= 1.0 - 0.35 * smoothstep(0.35, 0.85, length(uv * vec2f(1.0, 1.2)));
  return vec4f(pow(clamp(col, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)), 1.0);
}
`;

/**
 * Three soft orbs, indigo, pink and amber, drift under a fine square grid
 * on WebGPU. The grid pinches toward each orb like a spacetime diagram,
 * and its lines and crossings take the colour of the orb beneath; away
 * from them it fades to a faint hairline. With `interactive`, the pointer
 * is one more small well. It runs only while it's on screen and holds a
 * still frame with reduced motion; without WebGPU it shows a CSS grid over
 * the same glows.
 */
export const OrbGridShader = (props: OrbGridShaderProps) => {
  const {
    backgroundColor = "#09090b",
    cellSize = 32,
    intensity = 1,
    interactive = false,
    lineColor = "#ffffff",
    orbAColor = "#6366f1",
    orbBColor = "#ec4899",
    orbCColor = "#f59e0b",
    warp = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{
        background: backgroundColor,
        line: lineColor,
        orb_a: orbAColor,
        orb_b: orbBColor,
        orb_c: orbCColor,
      }}
      data-slot="orb-grid-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      interactive={interactive}
      still={3}
      uniforms={{
        cell_size: cellSize,
        intensity,
        warp,
      }}
      {...rest}
    />
  );
};

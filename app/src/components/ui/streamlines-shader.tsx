import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface StreamlinesShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** Where the flow runs fastest, over the shoulders of each obstacle, the lines warm to this. Any CSS colour. @default "#ff5a36" */
  accentColor?: string;
  /** The paper behind the lines. Any CSS colour. @default "#f5f4f0" */
  backgroundColor?: string;
  /** How strongly the lines show, from 0 (hidden) to 2 (bold). @default 1 */
  intensity?: number;
  /** The lines' colour. Any CSS colour. @default "#1d1d1f" */
  lineColor?: string;
  /** How many streamlines cross the height of the box, from 20 to 140. @default 60 */
  lines?: number;
  /** How many invisible cylinders the flow parts around, from 0 to 4. @default 2 */
  obstacles?: number;
  /** The lines' width in CSS pixels, from 0.5 to 2. @default 1 */
  thickness?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "repeating-linear-gradient(0deg,color-mix(in srgb,var(--shader-line,#1d1d1f) 16%,transparent) 0 1px,transparent 1px 1.6%), linear-gradient(var(--shader-background,#f5f4f0),var(--shader-background,#f5f4f0))";

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  pointer: vec2f,
  time: f32,
  pixel_ratio: f32,
  pointer_active: f32,
  intensity: f32,
  lines: f32,
  obstacles: f32,
  thickness: f32,
  line: vec3f,
  accent: vec3f,
  background: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

// pcg2d and simplex2d (condensed) from @vgpu/wgsl-std, MIT License,
// Copyright (c) 2025 Vercel, Inc.: https://github.com/vercel-labs/vgpu
fn pcg2d(value: vec2u) -> vec2u {
  var h = value * 1664525u + 1013904223u;
  h.x += h.y * 1664525u;
  h.y += h.x * 1664525u;
  h ^= h >> vec2u(16u);
  h.x += h.y * 1664525u;
  h.y += h.x * 1664525u;
  h ^= h >> vec2u(16u);
  return h;
}

fn simplex_kernel(cell: vec2i, d: vec2f) -> f32 {
  let index = pcg2d(bitcast<vec2u>(cell)).x & 7u;
  let axis = select(d.x, d.y, (index & 2u) != 0u);
  let axis_dot = select(axis, -axis, (index & 1u) != 0u);
  let sx = select(d.x, -d.x, (index & 1u) != 0u);
  let sy = select(d.y, -d.y, (index & 2u) != 0u);
  let g = select(axis_dot, 0.70710678 * (sx + sy), index >= 4u);
  let t = max(0.5 - dot(d, d), 0.0);
  return t * t * t * t * g;
}

fn simplex(p: vec2f) -> f32 {
  let base = floor(p + vec2f((p.x + p.y) * 0.36602540));
  let cell = vec2i(base);
  let d0 = p - (base - vec2f((base.x + base.y) * 0.21132487));
  let second = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), d0.x > d0.y);
  let d1 = d0 - second + vec2f(0.21132487);
  let d2 = d0 - vec2f(1.0) + vec2f(0.42264973);
  return 98.0 * (simplex_kernel(cell, d0) + simplex_kernel(cell + vec2i(second), d1) + simplex_kernel(cell + vec2i(1, 1), d2));
}

// Cylinder i of 4: its centre (xy) and radius (z), drifting slowly.
fn cylinder(i: i32, aspect: f32, t: f32) -> vec3f {
  var places = array<vec3f, 4>(
    vec3f(-0.20, 0.10, 0.10),
    vec3f(0.17, -0.13, 0.075),
    vec3f(0.36, 0.22, 0.055),
    vec3f(-0.37, -0.24, 0.065),
  );
  let b = places[i];
  let fi = f32(i);
  let drift = vec2f(0.04 * sin(t * 0.21 + 1.7 * fi), 0.05 * sin(t * 0.17 + 2.3 * fi + 1.0));
  let k = min(aspect, 1.0);
  return vec3f(b.x * aspect + drift.x * k, b.y + drift.y, b.z * k);
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let res = u.resolution;
  let px = 1.0 / res.y;
  let p = (vec2f(pos.x, res.y - pos.y) - 0.5 * res) * px;
  let mouse = (vec2f(u.pointer.x, res.y - u.pointer.y) - 0.5 * res) * px;
  let aspect = res.x / res.y;
  let t = u.time;

  // Potential flow from left to right, as a stream function: each cylinder
  // adds a doublet, a slowly swinging circulation and a faint wobble in its
  // wake; the fifth is the pointer, which grows in while the pointer is
  // over the box and shrinks away when it leaves.
  var psi = p.y;
  var solid = 0.0;
  for (var i = 0; i < 5; i++) {
    let fi = f32(i);
    let on = select(0.0, 1.0, fi < u.obstacles);
    let c = select(cylinder(min(i, 3), aspect, t) * vec3f(1.0, 1.0, on), vec3f(mouse, 0.09 * u.pointer_active), i == 4);
    let r = c.z;
    let d = p - c.xy;
    let r2 = max(dot(d, d), 1e-5);
    psi -= r * r * d.y / r2;
    psi += 0.15 * r * sin(t * 0.5 + 2.1 * fi) * log(r2);
    let behind = max(d.x - r, 0.0);
    let wake = smoothstep(0.0, 2.0 * r + px, behind) * exp(-behind / (8.0 * r + px)) * exp(-d.y * d.y / (2.0 * r * r + px));
    psi += 0.18 * r * wake * simplex(vec2f(behind / (r + px) * 0.35 - t * 0.6, d.y / (r + px) * 0.6 + 7.0 * fi));
    solid = max(solid, 1.0 - smoothstep(r - 3.0 * px, r - px, sqrt(r2)));
  }

  // Streamlines are isolines of psi, antialiased by its screen derivative
  // (taken here, in uniform control flow). Where they crowd closer than
  // about 3 device pixels they fade to their average ink.
  let s = psi * u.lines;
  let w = max(fwidth(s), 1e-4);
  let speed = length(vec2f(dpdx(psi), dpdy(psi))) / px;
  let half_width = 0.5 * u.thickness * u.pixel_ratio;
  let ink = clamp(half_width + 0.5 - abs(fract(s + 0.5) - 0.5) / w, 0.0, 1.0);
  let alpha = mix(ink, min(2.0 * half_width * w, 1.0), smoothstep(0.3, 0.6, w)) * u.intensity * (1.0 - solid);
  let tone = mix(u.line, u.accent, smoothstep(1.1, 1.7, speed));
  let color = mix(u.background, tone, clamp(alpha, 0.0, 1.0));
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * A wind tunnel on WebGPU: hairline streamlines run left to right, part
 * smoothly round invisible cylinders that drift, and close behind them in
 * a gently wavering wake, warming to an accent colour where the flow runs
 * fastest. With `interactive`, the pointer is one more cylinder. It runs
 * only while it's on screen and holds a still frame with reduced motion;
 * without WebGPU it shows faint CSS lines on the same paper.
 */
export const StreamlinesShader = (props: StreamlinesShaderProps) => {
  const {
    accentColor = "#ff5a36",
    backgroundColor = "#f5f4f0",
    intensity = 1,
    interactive = false,
    lineColor = "#1d1d1f",
    lines = 60,
    obstacles = 2,
    thickness = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{
        accent: accentColor,
        background: backgroundColor,
        line: lineColor,
      }}
      data-slot="streamlines-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      interactive={interactive}
      still={2}
      uniforms={{
        intensity,
        lines,
        obstacles,
        thickness,
      }}
      {...rest}
    />
  );
};

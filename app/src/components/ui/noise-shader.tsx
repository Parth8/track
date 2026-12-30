import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface NoiseShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** How fast the colours slide round the spectrum, on top of `speed`: 0 pins them. @default 1 */
  colorSpeed?: number;
  /** Where on the spectrum the colours start, from 0 to 1 (a full turn). @default 0 */
  hue?: number;
  /** How much finer each layer of the fractal noise is than the last, from 1.5 to 3. @default 2 */
  lacunarity?: number;
  /** How many layers of fractal noise add detail, from 1 to 8; the turbulence gets half as many. @default 4 */
  octaves?: number;
  /** How strong each finer layer is next to the last, from 0.2 (smooth) to 0.8 (grainy). @default 0.5 */
  persistence?: number;
  /** How much of the pattern fits in the box, from 0.5 (a few broad regions) to 6 (fine detail). @default 1 */
  scale?: number;
}

/** The look before the first frame and without WebGPU: a CSS background. */
const STILL =
  "radial-gradient(40% 30% at 52% 45%,#f414e8,transparent 70%), radial-gradient(30% 25% at 25% 15%,#2a7ae8,transparent 70%), radial-gradient(25% 30% at 95% 55%,#3a5ae8,transparent 70%), linear-gradient(180deg,#5a3ae8,#b018e8 45%,#c010d0 70%,#6a30e0)";

const FRAGMENT = /* wgsl */ `
// Hash without Sine (hash12, hash22), MIT License:
// Copyright (c) 2014 David Hoskins.
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
struct Params {
  resolution: vec2f,
  time: f32,
  colorSpeed: f32,
  hue: f32,
  lacunarity: f32,
  octaves: f32,
  persistence: f32,
  scale: f32,
}
@group(0) @binding(0) var<uniform> u: Params;

fn hash12(p: vec2f) -> f32 {
  var p3 = fract(p.xyx * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

fn hash22(p: vec2f) -> vec2f {
  var p3 = fract(p.xyx * vec3f(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Value noise from the hash, smoothly interpolated.
fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  let a = hash12(i);
  let b = hash12(i + vec2f(1.0, 0.0));
  let c = hash12(i + vec2f(0.0, 1.0));
  let d = hash12(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Fractal noise: octaves layers, each lacunarity times finer and
// persistence times weaker than the last.
fn fbm(p: vec2f, octaves: i32, persistence: f32, lacunarity: f32) -> f32 {
  var value = 0.0;
  var amplitude = 0.5;
  var frequency = 1.0;
  for (var i = 0; i < octaves; i++) {
    value += amplitude * noise(p * frequency);
    amplitude *= persistence;
    frequency *= lacunarity;
  }
  return value;
}

// The distance to the nearest of one random point per cell.
fn cells(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  var nearest = 1.0;
  for (var x = -1; x <= 1; x++) {
    for (var y = -1; y <= 1; y++) {
      let neighbor = vec2f(f32(x), f32(y));
      nearest = min(nearest, length(neighbor + hash22(i + neighbor) - f));
    }
  }
  return nearest;
}

// A cosine palette round the spectrum (Inigo Quilez's form).
fn palette(t: f32) -> vec3f {
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3f(0.0, 0.33, 0.67)));
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = vec2f(pos.x, u.resolution.y - pos.y) / u.resolution;
  let t = u.time;
  let octaves = clamp(i32(u.octaves), 1, 8);

  // A slow domain warp, then five kinds of noise on the warped point:
  // fractal, ridged, billowy, cellular and a fractal turbulence.
  let p0 = uv * u.scale;
  let p = p0 + vec2f(noise(p0 + vec2f(t, 0.0)), noise(p0 + vec2f(0.0, t))) * 0.1;
  let ridged = 1.0 - abs(noise(p * 2.0 + t * 0.1) * 2.0 - 1.0);
  let billowy = abs(noise(p * 4.0 - t * 0.05) * 2.0 - 1.0);
  var n = fbm(p, octaves, u.persistence, u.lacunarity) * 0.4;
  n += ridged * 0.3 + billowy * 0.2 + (1.0 - cells(p * 8.0)) * 0.1;
  n += fbm(p * 6.0, octaves / 2, 0.5, 2.0) * 0.1;
  n *= sin(t * 0.5) * 0.1 + 0.9;

  // The noise picks a hue that slides round the spectrum.
  var color = palette(n + t * u.colorSpeed * 0.1 + u.hue);
  color = pow(max(color, vec3f(0.0)), vec3f(0.8)) * 1.2;
  color *= 1.0 - length(uv - 0.5) * 0.5;
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * Colourful fractal noise on WebGPU: five kinds of noise, fractal, ridged,
 * billowy, cellular and turbulent, layered on a slowly warping plane and
 * mapped to a rainbow palette whose hues slide round the spectrum. It runs
 * only while it's on screen and holds a still frame with reduced motion;
 * without WebGPU it shows a CSS gradient of the same magenta and blue.
 */
export const NoiseShader = (props: NoiseShaderProps) => {
  const {
    colorSpeed = 1,
    hue = 0,
    lacunarity = 2,
    octaves = 4,
    persistence = 0.5,
    scale = 1,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      data-slot="noise-shader"
      fallback={STILL}
      fragment={FRAGMENT}
      still={8}
      uniforms={{ colorSpeed, hue, lacunarity, octaves, persistence, scale }}
      {...rest}
    />
  );
};

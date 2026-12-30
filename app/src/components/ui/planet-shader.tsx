import {
  ShaderCanvas,
  type ShaderCanvasProps,
} from "@/components/ui/shader-canvas";

export interface PlanetShaderProps
  extends Omit<
    ShaderCanvasProps,
    "colors" | "fragment" | "still" | "uniforms"
  > {
  /** The thin glow around the planet, brightest on its lit edge. Any CSS colour. @default "#6fb7ff" */
  atmosphereColor?: string;
  /** The lights of the night side's cities. Any CSS colour. @default "#ffcf7a" */
  cityLightsColor?: string;
  /** How strong the sunlight is, from 0 (night all over) to 2. @default 1 */
  intensity?: number;
  /** The continents. Any CSS colour. @default "#c9a46b" */
  landColor?: string;
  /** The ocean; the deeps are a darker shade, the shallows a lighter one. Any CSS colour. @default "#1d4e89" */
  oceanColor?: string;
  /** Where the planet sits: rising from the lower right, whole in the middle, or a curved horizon along the bottom. @default "bottom-right" */
  position?: "bottom-right" | "center" | "horizon";
  /** How big the planet is, from 0.5 to 2. At the lower right, its radius in box heights. @default 1.2 */
  size?: number;
}

const POSITIONS = { "bottom-right": 0, center: 1, horizon: 2 } as const;

/** The look before the first frame and without WebGPU, per position. */
const STILLS = {
  "bottom-right":
    "radial-gradient(68% 120% at 102% 176%,#03060fd9 0 90%,transparent 100%), radial-gradient(68% 120% at 78% 174%,var(--shader-ocean,#1d4e89) 0 99%,var(--shader-atmosphere,#6fb7ff) 100%,transparent 104%), linear-gradient(#03060f,#03060f)",
  center:
    "radial-gradient(22% 40% at 56% 52%,#03060fb3 0 80%,transparent 100%), radial-gradient(22.5% 40% at 50% 50%,var(--shader-ocean,#1d4e89) 0 97%,var(--shader-atmosphere,#6fb7ff) 99%,transparent 106%), linear-gradient(#03060f,#03060f)",
  horizon:
    "radial-gradient(162% 288% at 80% 362%,#03060fb3 0 85%,transparent 100%), radial-gradient(162% 288% at 50% 358%,var(--shader-ocean,#1d4e89) 0 99.6%,var(--shader-atmosphere,#6fb7ff) 100%,transparent 101.2%), linear-gradient(#03060f,#03060f)",
} as const;

const FRAGMENT = /* wgsl */ `
struct Params {
  resolution: vec2f,
  time: f32,
  pixel_ratio: f32,
  intensity: f32,
  size: f32,
  placement: u32,
  ocean: vec3f,
  land: vec3f,
  atmosphere: vec3f,
  city_lights: vec3f,
}
@group(0) @binding(0) var<uniform> u: Params;

const SPACE = vec3f(0.00006, 0.00026, 0.002);

fn linear(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

// pcg3d and simplex3d from @vgpu/wgsl-std (MIT): https://vgpu.sh
fn pcg3d(value: vec3u) -> vec3u {
  var h = value * 1664525u + 1013904223u;
  h.x += h.y * h.z;
  h.y += h.z * h.x;
  h.z += h.x * h.y;
  h ^= h >> vec3u(16u);
  h.x += h.y * h.z;
  h.y += h.z * h.x;
  h.z += h.x * h.y;
  h ^= h >> vec3u(16u);
  return h;
}

fn kernel3(cell: vec3i, d: vec3f) -> f32 {
  let t = max(0.5 - dot(d, d), 0.0);
  let index = pcg3d(bitcast<vec3u>(cell)).x % 12u;
  let pair = index / 4u;
  let a = select(d.x, d.y, pair == 2u);
  let b = select(select(d.y, d.z, pair == 1u), d.z, pair == 2u);
  let g = select(a, -a, (index & 1u) != 0u) + select(b, -b, (index & 2u) != 0u);
  return t * t * t * t * g;
}

fn simplex3d(p: vec3f) -> f32 {
  let base = floor(p + vec3f((p.x + p.y + p.z) / 3.0));
  let cell = vec3i(base);
  let d0 = p - (base - vec3f((base.x + base.y + base.z) / 6.0));
  var o1 = vec3f(0.0);
  var o2 = vec3f(0.0);
  if (d0.x >= d0.y) {
    if (d0.y >= d0.z) { o1 = vec3f(1.0, 0.0, 0.0); o2 = vec3f(1.0, 1.0, 0.0); }
    else if (d0.x >= d0.z) { o1 = vec3f(1.0, 0.0, 0.0); o2 = vec3f(1.0, 0.0, 1.0); }
    else { o1 = vec3f(0.0, 0.0, 1.0); o2 = vec3f(1.0, 0.0, 1.0); }
  } else {
    if (d0.y < d0.z) { o1 = vec3f(0.0, 0.0, 1.0); o2 = vec3f(0.0, 1.0, 1.0); }
    else if (d0.x < d0.z) { o1 = vec3f(0.0, 1.0, 0.0); o2 = vec3f(0.0, 1.0, 1.0); }
    else { o1 = vec3f(0.0, 1.0, 0.0); o2 = vec3f(1.0, 1.0, 0.0); }
  }
  var total = kernel3(cell, d0);
  total += kernel3(cell + vec3i(o1), d0 - o1 + vec3f(1.0 / 6.0));
  total += kernel3(cell + vec3i(o2), d0 - o2 + vec3f(1.0 / 3.0));
  total += kernel3(cell + vec3i(1), d0 - vec3f(0.5));
  return 76.0 * total;
}

fn fbm3(p0: vec3f, octaves: i32) -> f32 {
  var p = p0;
  var sum = 0.0;
  var amp = 1.0;
  var weight = 0.0;
  for (var i = 0; i < octaves; i++) {
    sum += amp * simplex3d(p);
    weight += amp;
    p = p * 2.03;
    amp *= 0.5;
  }
  return sum / weight;
}

fn unit(h: u32) -> f32 {
  return f32(h >> 8u) / 16777216.0;
}

// One city light per lit cell of a 3D grid on the surface.
fn cities(q: vec3f, cells: f32) -> f32 {
  let g = q * cells;
  let cell = floor(g);
  let h = pcg3d(bitcast<vec3u>(vec3i(cell)));
  let f = g - cell - (0.3 + 0.4 * vec3f(unit(h.x), unit(h.y), unit(h.z)));
  let on = select(0.0, 1.0, (h.x & 255u) < 110u);
  return on * exp(-dot(f, f) * 90.0) * (0.35 + 0.65 * unit(h.y ^ h.z));
}

// lowbias32 by Chris Wellons, public domain.
fn hash_u(x0: u32) -> u32 {
  var x = x0;
  x ^= x >> 16u; x *= 0x7feb352du;
  x ^= x >> 15u; x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

// The lit surface at normal n: land, sea, clouds and city lights.
fn world(n: vec3f, px: f32, r: f32, sun_dir: vec3f, sun: f32) -> vec3f {
  let ndl = dot(n, sun_dir);

  // Surface coordinates: the normal, tilted, turning slowly.
  let spin = u.time * 0.035;
  let q1 = vec3f(n.x, 0.92 * n.y - 0.39 * n.z, 0.39 * n.y + 0.92 * n.z);
  let q = vec3f(cos(spin) * q1.x + sin(spin) * q1.z, q1.y, cos(spin) * q1.z - sin(spin) * q1.x);

  // Land and sea, with a coast anti-aliased over the pixel's footprint.
  let height = fbm3(q * 1.6 + vec3f(3.1, 0.0, 7.4), 5);
  let aa = 3.0 * px / max(n.z, 0.05);
  let land_mask = smoothstep(0.12 - aa, 0.12 + aa, height);
  let ocean = linear(u.ocean);
  let sea = mix(ocean * 0.45, ocean * 1.35, smoothstep(-0.25, 0.12, height));
  let ground = linear(u.land) * mix(0.65, 1.15, smoothstep(0.12, 0.45, height));
  var surface = mix(sea, ground, land_mask);

  // Clouds in bands that drift a little faster than the ground.
  let cq = vec3f(cos(spin * 0.4) * q.x + sin(spin * 0.4) * q.z, q.y, cos(spin * 0.4) * q.z - sin(spin * 0.4) * q.x);
  let warp = fbm3(cq * 2.0 + vec3f(0.0, 5.0, 0.0), 2);
  let cloud = smoothstep(0.0, 0.55, fbm3(vec3f(cq.x, cq.y * 2.6, cq.z) * 2.2 + warp * 0.9 + vec3f(11.0, 0.0, 2.0), 4));

  // Sunlight: Lambert, sharpened a little for a crisp terminator and
  // warmer where it grazes, and a glint on open water.
  let lambert = pow(max(ndl, 0.0), 0.8);
  let sunlight = mix(vec3f(1.0, 0.45, 0.2), vec3f(1.0), smoothstep(0.0, 0.25, ndl)) * lambert * sun;
  let half_vec = normalize(sun_dir + vec3f(0.0, 0.0, 1.0));
  let glint = pow(max(dot(n, half_vec), 0.0), 45.0) * (1.0 - land_mask) * (1.0 - cloud) * lambert;
  surface = surface * (sunlight * 1.1 + 0.004) + vec3f(0.9, 0.85, 0.75) * glint * 0.5 * sun;
  surface = mix(surface, vec3f(0.85) * (sunlight + 0.003), cloud * 0.85);

  // City lights on the night side's land, thinned by cloud.
  let cells = clamp(r / (11.0 * u.pixel_ratio), 10.0, 90.0);
  let coast = 1.0 - smoothstep(0.1, 0.5, height);
  let night = 1.0 - smoothstep(-0.1, 0.05, ndl);
  let towns = cities(q, cells) * (0.4 + coast) + 0.012 * coast;
  surface += linear(u.city_lights) * towns * land_mask * night * (1.0 - 0.85 * cloud) * 1.6;
  return surface;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let res = u.resolution;
  let p = vec2f(pos.x, res.y - pos.y);
  let s = clamp(u.size, 0.5, 2.0);

  // Where the planet sits, and its radius, in pixels.
  var r = s * res.y;
  var c = vec2f(0.78 * res.x, 0.46 * res.y - r);
  if (u.placement == 1u) {
    r = s * 0.33 * res.y;
    c = 0.5 * res;
  } else if (u.placement == 2u) {
    r = s * 2.4 * res.y;
    c = vec2f(0.5 * res.x, 0.3 * res.y - r);
  }

  // The analytic sphere, seen from far away: the normal at the hit.
  let d = (p - c) / r;
  let d2 = dot(d, d);
  let px = 1.0 / r;
  let z = sqrt(max(1.0 - d2, 0.0));
  let n = vec3f(d, z);
  let cover = clamp((1.0 - sqrt(d2)) / px + 0.5, 0.0, 1.0);
  let sun_dir = normalize(vec3f(-0.85, 0.22, -0.3));
  let sun = clamp(u.intensity, 0.0, 2.0);
  // The surface, only where the planet covers the pixel.
  var surface = vec3f(0.0);
  if (cover > 0.0) {
    surface = world(n, px, r, sun_dir, sun);
  }

  // The atmosphere: light through a thin shell, by its chord length,
  // brightest on the lit limb, with a soft halo outside.
  let ra = 1.03;
  let outer = sqrt(max(ra * ra - d2, 0.0));
  let chord = select(outer - z, 2.0 * outer, d2 >= 1.0) / (2.0 * sqrt(ra * ra - 1.0));
  let shell = vec3f(d / ra, outer / ra);
  let lit_limb = smoothstep(-0.15, 0.5, dot(shell, sun_dir));
  let halo = exp(-max(sqrt(d2) - 1.0, 0.0) * 45.0) * (1.0 - cover);
  let air = (1.0 - exp(-2.0 * chord)) + 0.3 * halo;
  let atmosphere = linear(u.atmosphere) * air * (0.03 + 0.9 * lit_limb * sun);

  // Sparse stars behind, 1 CSS pixel each.
  let cell_px = 7.0 * u.pixel_ratio;
  let sc = bitcast<vec2u>(vec2i(floor(pos.xy / cell_px)));
  let sh = hash_u(sc.x ^ hash_u(sc.y));
  let spot = (vec2f(f32(sh & 255u), f32((sh >> 8u) & 255u)) / 255.0 * 0.6 + 0.2) * cell_px;
  let sd = (pos.xy - floor(pos.xy / cell_px) * cell_px - spot) / u.pixel_ratio;
  let star = select(0.0, 1.0, (sh >> 16u) % 100u < 3u) * exp(-dot(sd, sd) * 2.0) * unit(hash_u(sh));

  var col = SPACE + vec3f(0.6, 0.65, 0.8) * star * (1.0 - min(air, 1.0));
  col = mix(col, surface, cover) + atmosphere;
  return vec4f(pow(clamp(col, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)), 1.0);
}
`;

/**
 * A lit ocean planet on WebGPU, rising from the lower right: ochre
 * continents under drifting cloud bands, a crisp terminator, warm city
 * lights on the night side and a thin blue atmosphere brightest on the lit
 * edge, over sparse stars. It turns slowly. It runs only while it's on
 * screen and holds a still frame with reduced motion; without WebGPU it
 * shows a CSS disc and rim in the same colours.
 */
export const PlanetShader = (props: PlanetShaderProps) => {
  const {
    atmosphereColor = "#6fb7ff",
    cityLightsColor = "#ffcf7a",
    intensity = 1,
    landColor = "#c9a46b",
    oceanColor = "#1d4e89",
    position = "bottom-right",
    size = 1.2,
    className,
    ...rest
  } = props;
  return (
    <ShaderCanvas
      className={className}
      colors={{
        atmosphere: atmosphereColor,
        city_lights: cityLightsColor,
        land: landColor,
        ocean: oceanColor,
      }}
      data-slot="planet-shader"
      fallback={STILLS[position]}
      fragment={FRAGMENT}
      still={4}
      uniforms={{ intensity, placement: POSITIONS[position], size }}
      {...rest}
    />
  );
};

import {
  BackgroundCanvas,
  type BackgroundCanvasProps,
} from "@/components/ui/background-canvas";

export interface GradientProps
  extends Omit<
    BackgroundCanvasProps,
    | "atlas"
    | "colors"
    | "palettes"
    | "scene"
    | "simulation"
    | "still"
    | "uniforms"
  > {
  /**
   * The direction the palette runs and the bands travel, in degrees as in a
   * CSS gradient: 0 runs to the top, 90 to the right. A conic gradient
   * starts its sweep there.
   *
   * @default 135
   */
  angle?: number;
  /**
   * Two to eight CSS colors, in the order the bands run. The palette runs
   * first to last and back, so only neighbors in the list ever blend. Theme
   * variables such as `var(--primary)` follow your theme.
   *
   * @default ["#fb923c", "#f472b6", "#6366f1", "#38bdf8"]
   */
  colors?: string[];
  /**
   * How much the folds are lit, from 0 (flat color) to 2: where the bands
   * bunch up they deepen, where they stretch out they lighten.
   *
   * @default 1
   */
  contrast?: number;
  /**
   * How much fine ripple the bands carry on top of their broad bends, from
   * 0 to 1.
   *
   * @default 0.5
   */
  detail?: number;
  /**
   * How fast the bands travel along the angle, from 0 (they hold their
   * place and only bend) to 2.
   *
   * @default 1
   */
  flow?: number;
  /**
   * How strongly the color sits on the surface, from 0 to 2. Below 1 it
   * thins toward the surface. At 1 every color is held to a tone copy reads
   * on: light enough on a light surface, deep enough on a dark one. Toward 2
   * that hold lets go and the palette shows as written.
   *
   * @default 1
   */
  intensity?: number;
  /**
   * Where a radial or conic gradient is centered: the middle of the box or
   * the middle of one of its edges. A linear gradient ignores it.
   *
   * @default "center"
   */
  origin?: "center" | "top" | "bottom" | "left" | "right";
  /**
   * How many times the palette runs across the box: higher packs more,
   * narrower bands. A conic gradient rounds it to a whole number.
   *
   * @default 1
   */
  scale?: number;
  /**
   * Another layout of the bends, from 0 to 20.
   *
   * @default 0
   */
  seed?: number;
  /**
   * How widely each color melts into the next, from 0 (flat bands with a
   * crisp edge) to 1 (one continuous blend).
   *
   * @default 1
   */
  softness?: number;
  /**
   * The shape of the bands: `linear` runs them across the box, `radial`
   * rings them around the origin, `conic` fans them out from it.
   *
   * @default "linear"
   */
  type?: "linear" | "radial" | "conic";
  /**
   * How far slow noise bends the bands, from 0 (straight, as in CSS) to 2.
   *
   * @default 1
   */
  warp?: number;
}

/** Orange, pink, indigo and sky. */
const COLORS = ["#fb923c", "#f472b6", "#6366f1", "#38bdf8"];

/** The origin from the middle of the box, in half boxes (y up). */
const ORIGINS = {
  bottom: [0, -1],
  center: [0, 0],
  left: [-1, 0],
  right: [1, 0],
  top: [0, 1],
} as const;

const TYPES = { conic: 2, linear: 0, radial: 1 } as const;

// data
const SCENE = /* glsl */ `
uniform vec3 uColors[8];
uniform int uColorsCount;
uniform float uAngle;
uniform float uContrast;
uniform float uDetail;
uniform float uFlow;
uniform float uIntensity;
uniform vec2 uOrigin;
uniform float uScale;
uniform float uSeed;
uniform float uSoftness;
uniform float uType;
uniform float uWarp;

// One palette color in OKLab, held to a tone copy reads on: lifted on a light
// surface, lowered on a dark one, where a warm color turns to ember red, never
// brown. Past intensity 1 the hold lets go.
vec3 tone(vec3 color) {
  vec3 lab = toOklab(color);
  float push = clamp(uIntensity - 1.0, 0.0, 1.0);
  float lo = mix(0.64, 0.0, push), hi = mix(0.545, 1.0, push);
  float lifted = 0.5 * (lab.x + lo + sqrt((lab.x - lo) * (lab.x - lo) + 0.004));
  float deep = lab.x * mix(0.86, 1.0, push);
  float lowered = 0.5 * (deep + hi - sqrt((deep - hi) * (deep - hi) + 0.004));
  float hue = atan(lab.z, lab.y + 1e-6);
  float warm = smoothstep(0.4, 0.85, hue) * (1.0 - smoothstep(1.8, 2.3, hue));
  float drop = max(lab.x - lowered, 0.0) * warm * uDark;
  float chroma = max(length(lab.yz), 1e-4);
  lab.yz = rotate(min(drop * 2.8, max(hue - 0.35, 0.0))) * lab.yz * clamp(0.2 / chroma, 1.0, 1.0 + drop * 2.4);
  lab.x = mix(lifted, lowered, uDark);
  return lab;
}

// The palette there and back, so only neighbors in the list ever blend.
// edge is one device pixel in runs of the palette: a flat band stays antialiased.
vec3 band(float t, float edge) {
  int last = max(uColorsCount - 1, 1);
  float x = (1.0 - abs(fract(t * 0.5) * 2.0 - 1.0)) * float(last);
  int i = int(min(floor(x), float(last - 1)));
  float soft = clamp(max(uSoftness, edge * float(last)) * 0.5, 0.0, 0.5);
  return mix(tone(uColors[i]), tone(uColors[min(i + 1, uColorsCount - 1)]), smoothstep(0.5 - soft, 0.5 + soft, x - float(i)));
}

vec4 scene(vec2 frag) {
  float side = min(uResolution.x, uResolution.y);
  // The box with its shorter side spanning 1, so the bends never stretch.
  vec2 box = uResolution / side;
  vec2 p = fitted(frag);
  float time = uTime * 0.04;
  // The run: across the box along the angle, out from the origin, or around it.
  vec2 dir = vec2(sin(uAngle), cos(uAngle));
  vec2 from = p - uOrigin * 0.5 * box;
  float r = max(length(from), 1e-4);
  float run, slope;
  if (uType < 0.5) {
    slope = uScale / (abs(dir.x) * box.x + abs(dir.y) * box.y);
    run = dot(p, dir) * slope + 0.5;
  } else if (uType < 1.5) {
    slope = uScale / length((0.5 + 0.5 * abs(uOrigin)) * box);
    run = r * slope;
  } else {
    float turns = 2.0 * max(floor(uScale + 0.5), 1.0);
    slope = turns / (TAU * max(r, 0.3));
    run = (atan(from.x, from.y) - uAngle) / TAU * turns;
  }
  // The bend, in short sides: two slow layers of noise, the finer one carried
  // by the broader. A stronger warp is also a broader one, so bands never break up.
  vec2 q = p + uSeed * 5.3;
  float broad = snoise(q * 0.6 / max(uWarp, 1.0) + vec2(time, -time * 0.6));
  float fine = snoise(rotate(1.1) * q * 1.5 + vec2(-time * 0.9, time * 1.2) + broad * 0.4);
  // The bands bow toward the pointer.
  vec2 away = p - (uPointer.xy - 0.5 * uResolution) / side;
  float bend = (broad * 0.24 * uWarp + fine * 0.07 * uDetail * min(uWarp, 1.0) + uPointer.z * 0.14 * exp(-dot(away, away) * 7.0)) * slope;
  // The bands slide into place as it first shows, then travel along the run.
  float t = run + bend - uTime * 0.02 * uFlow + (1.0 - uIntro) * 0.3;
  float edge = slope / side + length(vec2(dFdx(bend), dFdy(bend)));
  vec3 lab = band(t, edge * 1.5);
  // Light travels with the bands, two crests to a run of the palette: a crest
  // thins toward a light surface, the trough between two sinks into a dark one.
  float glow = snoise(q * 0.35 + vec2(4.0 - time * 0.5, time * 0.3));
  float lit = smoothstep(0.0, 1.0, 0.5 + 0.2 * uDark - 0.5 * cos(2.0 * TAU * t + 1.6 * glow));
  float shade = (1.0 - lit) * uDark * uContrast / (0.6 + 0.4 * uContrast);
  lab.x *= 1.0 - 0.2 * shade;
  float thin = mix(lit * 0.25 * uContrast, shade * 0.6, uDark);
  float amount = min(uIntensity, 1.0) * clamp(1.0 - thin, 0.0, 1.0);
  return paint(fromOklab(lab), amount);
}
`;

/**
 * A flowing gradient that fills the box behind whatever you put inside it:
 * the palette runs across the box in wide bands, as in a CSS gradient, and
 * slow noise bends them into folds that travel along the angle. Where the
 * bands bunch up they deepen, where they stretch out they lighten. The
 * colors are mixed in OKLab; on a light surface they are held light enough
 * for dark copy, on a dark one deep enough for light copy. The bands bow
 * toward the pointer. It runs only while it's on screen and holds a still
 * frame with reduced motion.
 */
export const Gradient = (props: GradientProps) => {
  const {
    angle = 135,
    colors = COLORS,
    contrast = 1,
    detail = 0.5,
    flow = 1,
    intensity = 1,
    origin = "center",
    scale = 1,
    seed = 0,
    softness = 1,
    type = "linear",
    warp = 1,
    ...rest
  } = props;
  return (
    <BackgroundCanvas
      data-slot="gradient"
      palettes={{ uColors: colors }}
      scene={SCENE}
      still={6}
      uniforms={{
        uAngle: (angle * Math.PI) / 180,
        uContrast: contrast,
        uDetail: detail,
        uFlow: flow,
        uIntensity: intensity,
        uOrigin: ORIGINS[origin],
        uScale: scale,
        uSeed: seed,
        uSoftness: softness,
        uType: TYPES[type],
        uWarp: warp,
      }}
      {...rest}
    />
  );
};

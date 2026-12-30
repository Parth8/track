import * as React from "react";
import {
  buildModuleUrl, CameraEventType, Cartesian2, Cartesian3, CesiumWidget, Color, HeadingPitchRange, HorizontalOrigin, ImageryLayer, JulianDate, LabelCollection, LabelStyle,
  Material, Matrix4, PointPrimitiveCollection, PolylineCollection, ScreenSpaceEventHandler, ScreenSpaceEventType, SingleTileImageryProvider, VerticalOrigin,
} from "@cesium/engine";
import { PlaneIcon, SquareIcon, SunMoonIcon, TrainFrontIcon, XIcon } from "lucide-react";
import { arcs, viewOf, worldLines } from "~/globe.js";
import { greatCircle, prefersReducedMotion } from "~/util.js";
import { Button } from "@/components/ui/button";
import { Carousel, type CarouselApi, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import { Spinner } from "@/components/ui/spinner";
import { Toggle } from "@/components/ui/toggle";
import { present } from "@/components/app/present";
import { cn } from "@/lib/utils";

type Route = { from: [number, number]; to: [number, number]; kind: "train" | "flight"; ends: { code: string; name: string }[]; trips: number };

// Its pictures and its worker are this site's own files (vite.config.ts): nothing is asked of anyone else
(buildModuleUrl as any).setBaseUrl("/cesium/");

const EARTH = 6378137;
const BANDS = ["#2f5dff", "#4fc3ff", "#3fdca4", "#ffd23f", "#ff8a35", "#ff4d6d"];
const NARROWEST = 2600e3; // metres across: closer than this, the earth's picture runs out of detail

export const openEarth = (routes: Route[]) => present({ title: "Your travels in 3D", full: "dark", body: (close) => <Earth routes={routes} close={close} /> });

/** A line of light: a bright core in a soft glow, drawn as far as `grow`, a comet running along it. */
const light = (color: InstanceType<typeof Color>) => new Material({
  translucent: true,
  fabric: {
    type: "TrackLight", // unnamed, Cesium would keep every one ever made, and its canvas with it
    uniforms: { color, grow: 0, run: -1, dim: 1 },
    source: `czm_material czm_getMaterial(czm_materialInput i) {
      czm_material m = czm_getDefaultMaterial(i);
      float s = i.st.s, e = 1. - abs(i.st.t - .5) * 2.;
      float core = smoothstep(.7, .86, e), glow = e * e * .42;
      float d = run - s;
      float tail = d > 0. ? exp(-d * 9.) : exp(d * 160.);
      m.diffuse = vec3(0.);
      m.emission = mix(color.rgb, vec3(1.), clamp(tail * core * 1.1, 0., 1.));
      m.alpha = (max(core, glow) + tail * glow * 1.3) * dim * step(s, grow);
      return m;
    }`,
  },
});

/** Points along a route, lifted off the ground: high for a flight, just clear of it for a train. */
function path(r: Route) {
  const pts: [number, number][] = greatCircle(r.from, r.to, 64);
  const [a, b] = [pts[0], pts.at(-1)!].map(([x, y]) => Cartesian3.fromDegrees(x, y));
  const lift = r.kind === "flight" ? Math.min(900e3, Cartesian3.distance(a, b) * 0.16) : 6e3;
  return pts.map(([x, y], i) => Cartesian3.fromDegrees(x, y, 3e3 + Math.sin((i / (pts.length - 1)) * Math.PI) * lift));
}

/** The globe itself. Returns what the screen asks of it. */
function build(box: HTMLElement, routes: Route[], ready: () => void) {
  const still = prefersReducedMotion();
  const w = new CesiumWidget(box, {
    baseLayer: ImageryLayer.fromProviderAsync(SingleTileImageryProvider.fromUrl("/earth/day-large.webp"), { saturation: 1.25, contrast: 1.08, brightness: 1.35, gamma: 1.1 }),
    creditContainer: document.createElement("div"), // named under the globe and in Sources
    scene3DOnly: true,
    showRenderLoopErrors: false,
    msaaSamples: 4,
    orderIndependentTranslucency: false, // two more screens of memory, for lines that never cross close up
  });
  const { scene } = w;
  const { camera, screenSpaceCameraController: hand } = scene;
  // Two dots a point at most. The scale is on top of the screen's own (3 on an iPhone): 2 here would
  // draw 6 dots a point, more than a gigabyte, and iOS closes the app
  w.useBrowserRecommendedResolution = false;
  w.resolutionScale = Math.min(2, devicePixelRatio) / devicePixelRatio;
  // City lights, on the side where it's night
  const night = ImageryLayer.fromProviderAsync(SingleTileImageryProvider.fromUrl("/earth/night-large.webp"), { dayAlpha: 0, nightAlpha: 1, brightness: 4, contrast: 1.25 } as any);
  scene.imageryLayers.add(night);
  if (scene.moon) scene.moon.show = false;
  scene.globe.showGroundAtmosphere = true;
  scene.globe.baseColor = Color.fromCssColorString("#0a1a3a");
  scene.globe.atmosphereLightIntensity = 14;
  scene.globe.enableLighting = true;
  hand.enableTilt = false;
  hand.zoomEventTypes = [CameraEventType.WHEEL, CameraEventType.PINCH, CameraEventType.RIGHT_DRAG];

  // Coasts and borders in lines, so they stay sharp however close you are
  const lines = scene.primitives.add(new PolylineCollection()) as PolylineCollection;
  worldLines().then((world: any) => {
    if (!world || w.isDestroyed()) return;
    const draw = (list: [number, number][][], alpha: number) => {
      const material = Material.fromType("Color", { color: Color.WHITE.withAlpha(alpha) });
      list.forEach((l) => lines.add({ positions: l.map(([x, y]) => Cartesian3.fromDegrees(x, y, 1500)), width: 1, material }));
    };
    draw(world.land, 0.26);
    draw(world.borders, 0.18);
  });

  const roads = scene.primitives.add(new PolylineCollection()) as PolylineCollection;
  const dots = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  const words = scene.primitives.add(new LabelCollection()) as LabelCollection;
  const drawn = routes.map((r, i) => {
    const color = Color.fromCssColorString(BANDS[i % 6]);
    const pts = path(r);
    const line = roads.add({ positions: pts, width: 16, material: light(color) });
    const ends = [pts[0], pts.at(-1)!].map((position) => dots.add({ position, pixelSize: 8, color: Color.WHITE, outlineColor: color, outlineWidth: 3 }));
    const names = r.ends.map((e, k) => words.add({
      position: k ? pts.at(-1)! : pts[0], text: e.name, show: false, font: '600 26px "Geist Variable", system-ui, sans-serif', scale: 0.5, fillColor: Color.WHITE,
      outlineColor: Color.fromCssColorString("#04060d").withAlpha(0.85), outlineWidth: 6, style: LabelStyle.FILL_AND_OUTLINE,
      horizontalOrigin: HorizontalOrigin.CENTER, verticalOrigin: VerticalOrigin.BOTTOM, pixelOffset: new Cartesian2(0, -12),
    }));
    return { pts, ends, names, u: line.material.uniforms as any, born: 2200 + i * 260, speed: 1 / (2600 + pts.length * 20 + Cartesian3.distance(pts[0], pts.at(-1)!) / 2500) };
  });

  // How far away the whole earth, or a stretch of it, fills the screen
  const half = () => Math.min(Math.PI / 6, Math.atan(Math.tan(Math.PI / 6) * Math.min(box.clientWidth / box.clientHeight, box.clientHeight / box.clientWidth)));
  const whole = () => EARTH / Math.sin(half()) * 1.12 - EARTH;
  hand.minimumZoomDistance = NARROWEST / 3;
  hand.maximumZoomDistance = whole() * 1.7;

  let spinning = !still;
  const look = (list: Route[], seconds: number) => {
    const v = viewOf(arcs(list));
    const reach = Math.max(...list.map((r) => Cartesian3.distance(Cartesian3.fromDegrees(...r.from), Cartesian3.fromDegrees(...r.to))));
    const height = list.length > 1 ? whole() / Math.min(1.7, v.zoom) : Math.min(whole(), Math.max(NARROWEST, reach * 1.9) / 2 / Math.tan(half()));
    camera.flyTo({ destination: Cartesian3.fromDegrees(v.lon, v.lat, height), duration: still ? 0 : seconds });
  };
  const from = viewOf(arcs(routes));
  camera.setView({ destination: Cartesian3.fromDegrees(from.lon - (still ? 0 : 70), from.lat / 2, whole() * 1.6) });
  look(routes, 2.6);

  const touch = new ScreenSpaceEventHandler(scene.canvas);
  for (const t of [ScreenSpaceEventType.LEFT_DOWN, ScreenSpaceEventType.PINCH_START, ScreenSpaceEventType.WHEEL]) touch.setInputAction(() => (land(), (spinning = false)), t as any);

  /** The flight along one route: it follows the light from just behind, the horizon ahead. */
  let ride: { d: (typeof drawn)[number]; r: Route; t: number; dur: number; far: number; done: () => void } | null = null;
  const land = () => {
    if (!ride) return;
    const { done } = ride;
    ride = null;
    camera.lookAtTransform(Matrix4.IDENTITY);
    done();
  };
  const soft = (k: number) => k * k * (3 - 2 * k);
  const spot = (d: (typeof drawn)[number], f: number) => {
    const g = Math.max(0, Math.min(0.9999, f)) * (d.pts.length - 1);
    return Cartesian3.lerp(d.pts[Math.floor(g)], d.pts[Math.floor(g) + 1], g % 1, new Cartesian3());
  };

  const t0 = performance.now();
  let last = t0;
  let arrived = t0 + 2800;
  const tick = () => {
    const now = performance.now();
    const dt = Math.min(60, now - last);
    last = now;
    if (spinning && now > arrived) camera.rotate(Cartesian3.UNIT_Z, -dt * 0.00005);
    for (const d of drawn) {
      const age = now - t0 - d.born;
      d.u.grow = still ? 1 : soft(Math.max(0, Math.min(1, age / 1100)));
      d.u.run = still ? -1 : age < 1100 ? d.u.grow : ((age - 1100) * d.speed * 1.0) % 1.3;
    }
    if (ride) {
      const { d, r, far } = ride;
      const k = Math.min(1, (ride.t += dt) / ride.dur);
      const f = soft(k);
      d.u.grow = 1;
      d.u.run = f;
      const [a, b] = [Math.min(0.97, f), Math.min(0.97, f) + 0.03].map((v) => greatCircle(r.from, r.to, 100)[Math.round(v * 100)] as [number, number]);
      const R = Math.PI / 180;
      const heading = Math.atan2(Math.sin((b[0] - a[0]) * R) * Math.cos(b[1] * R), Math.cos(a[1] * R) * Math.sin(b[1] * R) - Math.sin(a[1] * R) * Math.cos(b[1] * R) * Math.cos((b[0] - a[0]) * R));
      // Down behind it at the start, up and over at the end
      const low = Math.sin(Math.min(1, k * 1.15) * Math.PI) ** 0.7 || 0;
      camera.lookAt(spot(d, f), new HeadingPitchRange(heading, -(85 - 47 * low) * R, far * (1.5 - 0.5 * low)));
      if (k === 1) land();
    }
  };
  scene.preUpdate.addEventListener(tick);
  let shown = false;
  scene.globe.tileLoadProgressEvent.addEventListener((left: number) => {
    if (!shown && left === 0) (shown = true), ready();
  });

  return {
    /** One route (its number), or all of them (-1). */
    pick(n: number) {
      land();
      drawn.forEach((d, i) => {
        const on = n < 0 || n === i;
        d.u.dim = on ? 1 : 0.16;
        if (n === i) d.born = performance.now() - t0 + 700; // drawn again as you arrive
        d.ends.forEach((e) => (e.show = on));
        d.names.forEach((l) => (l.show = n === i));
      });
      spinning = !still && n < 0;
      arrived = performance.now() + 1700;
      look(n < 0 ? routes : [routes[n]], 1.5);
    },
    /** Day and night as they are this minute, or the whole earth lit. */
    fly(n: number, done: () => void) {
      const [d, r] = [drawn[n], routes[n]];
      const reach = Cartesian3.distance(d.pts[0], d.pts.at(-1)!);
      land();
      camera.cancelFlight();
      spinning = false;
      ride = { d, r, t: 0, dur: 6500 + Math.min(6000, reach / 1500), far: Math.max(NARROWEST, Math.min(5200e3, reach * 0.7)), done };
    },
    land,
    light(real: boolean) {
      night.show = real;
      scene.globe.enableLighting = real;
      w.clock.currentTime = JulianDate.now();
    },
    end() {
      const gl = scene.canvas.getContext("webgl2");
      touch.destroy();
      w.destroy();
      gl?.getExtension("WEBGL_lose_context")?.loseContext(); // its memory now, not whenever the browser tidies up
    },
  };
}

function Earth({ routes, close }: { routes: Route[]; close: () => void }) {
  const box = React.useRef<HTMLDivElement>(null);
  const globe = React.useRef<ReturnType<typeof build> | null>(null);
  const [state, set] = React.useState<"loading" | "ready" | "failed">("loading");
  const [api, setApi] = React.useState<CarouselApi>();
  const [at, setAt] = React.useState(0);
  const [real, setReal] = React.useState(true);
  const [flying, setFlying] = React.useState(false);
  React.useEffect(() => {
    try {
      globe.current = build(box.current!, routes, () => set("ready"));
    } catch {
      set("failed"); // no WebGL here
    }
    return () => void (globe.current?.end(), (globe.current = null));
  }, []);
  React.useEffect(() => {
    if (!api) return;
    const turn = () => {
      const i = api.selectedScrollSnap();
      setAt(i);
      globe.current?.pick(i - 1);
    };
    api.on("select", turn);
    return () => void api.off("select", turn);
  }, [api]);
  const glass = "rounded-full bg-black/45 text-white backdrop-blur-xl hover:bg-black/65 hover:text-white";
  const trips = routes.reduce((n, r) => n + r.trips, 0);
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-[#04060d] text-white">
      <div ref={box} role="img" aria-label={`The earth, with your ${routes.length} route${routes.length === 1 ? "" : "s"} on it`} className={cn("absolute inset-0 transition-opacity duration-700 [&_.cesium-widget]:size-full [&_canvas]:size-full! [&_canvas]:touch-none [&_canvas]:outline-none", state === "loading" && "opacity-0")} />
      {state === "ready" ? null : (
        <div role="status" className="absolute inset-0 grid place-items-center content-center gap-3 p-8 text-center text-white/75">
          {state === "loading" ? <><Spinner className="size-7" />Bringing the earth</> : "This browser can't draw the 3D globe. The one on You still works."}
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))] [&>*]:pointer-events-auto">
        <Toggle pressed={real} onPressedChange={(v) => (setReal(v), globe.current?.light(v))} className={cn(glass, "h-11 gap-2 px-4 font-semibold data-[state=on]:bg-white data-[state=on]:text-[#0d1033]")}><SunMoonIcon />Day and night now</Toggle>
        <Button size="icon" variant="ghost" aria-label="Close" className={cn(glass, "size-11 [&_svg]:size-5")} onClick={close}><XIcon /></Button>
      </div>
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#04060d]/85 to-transparent pt-16 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {at && !prefersReducedMotion() ? (
          <div className="mb-3 flex justify-center">
            <Button size="lg" className="h-12 rounded-full bg-white px-6 font-semibold text-[#0d1033] shadow-xl hover:bg-white/90" onClick={() => (flying ? globe.current?.land() : (setFlying(true), globe.current?.fly(at - 1, () => setFlying(false))))}>
              {flying ? <SquareIcon className="fill-current" /> : routes[at - 1].kind === "train" ? <TrainFrontIcon /> : <PlaneIcon />}
              {flying ? "Stop" : routes[at - 1].kind === "train" ? "Ride this route" : "Fly this route"}
            </Button>
          </div>
        ) : null}
        <Carousel setApi={setApi} opts={{ align: "center", containScroll: false }} aria-label="Your routes">
          <CarouselContent className="ml-0">
            {[null, ...routes].map((r, i) => {
              const I = r?.kind === "train" ? TrainFrontIcon : PlaneIcon;
              return (
                <CarouselItem key={i} className="basis-auto px-1.5">
                  <button type="button" aria-pressed={at === i} onClick={() => api?.scrollTo(i)} className={cn("tap flex h-full w-72 items-center gap-3 rounded-3xl p-4 text-left backdrop-blur-xl transition-colors outline-none focus-visible:ring-3 focus-visible:ring-white/60", at === i ? "bg-white text-[#0d1033]" : "bg-black/45 text-white")}>
                    {r ? <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full text-[#0d1033] [&_svg]:size-5" style={{ background: BANDS[(i - 1) % 6] }}><I /></span> : <span aria-hidden className="flex size-10 shrink-0 flex-col overflow-hidden rounded-full">{BANDS.map((c) => <i key={c} className="flex-1" style={{ background: c }} />)}</span>}
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{r ? `${r.ends[0].name} to ${r.ends[1].name}` : `All ${routes.length} route${routes.length === 1 ? "" : "s"}`}</span>
                      <span className="block text-sm opacity-70">{r ? `${r.trips} trip${r.trips === 1 ? "" : "s"}` : `${trips} trips`}</span>
                    </span>
                  </button>
                </CarouselItem>
              );
            })}
          </CarouselContent>
        </Carousel>
        <p className="mt-2 text-center text-xs text-white/60">Drawn with CesiumJS. Earth by NASA Earth Observatory.</p>
      </div>
    </div>
  );
}

import * as React from "react";
import { greatCircle } from "~/util.js";
import { isStay } from "~/plans.js";
import { MapCamera, MapControlGroup, MapControls, MapMarker, MapMarkerContent, MapRoute, MapView, MapZoomIn, MapZoomOut } from "@/components/ui/map";
import { calm } from "@/components/app/route-canvas";
import { cn } from "@/lib/utils";
import { modeOf, pill } from "./words";

type At = [number, number];
const at = (p: any): At => [p.lon, p.lat];

/** Every leg with both ends placed: a flight along its great circle, anything else straight and dashed (its real road or track isn't known). */
export default function JourneyMap({ legs, me, follow }: { legs: any[]; me: any; follow: boolean }) {
  const dark = document.documentElement.dataset.theme === "dark";
  const [first] = React.useState(() => legs);
  const moves = legs.filter((l) => !isStay(l));
  const lines = moves.map((l) => ({ l, pts: (l.mode === "flight" ? greatCircle(at(l.from), at(l.to), 64) : [at(l.from), at(l.to)]) as At[] }));
  const [x, y] = [0, 1].map((k) => [...lines.flatMap((q) => q.pts.map((p) => p[k])), ...legs.map((l) => at(l.from)[k])]);
  const box: [At, At] = [[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]];
  const zero = !me;
  const go = (id: string) => document.querySelector(`[data-leg="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  const dots = [...new Map(moves.flatMap((l) => [l.from, l.to]).map((p) => [`${p.lat.toFixed(3)},${p.lon.toFixed(3)}`, p])).values()];
  return (
    <MapView aria-label="Map of this journey" basemap={dark ? "theme" : "original"} className="size-full rounded-none" defaultViewport={{ center: at(first[0].from), zoom: 4 }} options={{ cooperativeGestures: true, dragRotate: false, pitchWithRotate: false, fadeDuration: 150, attributionControl: { compact: true } }} onReady={(m: any) => (calm(m), m.getContainer().querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show"))}>
      {follow && me ? <MapCamera center={at(me)} zoom={13} /> : <MapCamera bounds={box} padding={{ top: 72, bottom: 48, left: 56, right: 56 }} maxZoom={12} duration={zero ? 0 : 900} />}
      {lines.map(({ l, pts }) => <MapRoute key={l.id} coordinates={pts} color={modeOf(l.mode).ink} width={5} opacity={l.state === "done" ? 0.45 : 1} dashArray={l.mode === "flight" ? undefined : [0.2, 1.7]} />)}
      {dots.map((p: any) => <MapMarker key={`${p.lat},${p.lon}`} longitude={p.lon} latitude={p.lat} label={p.name}><MapMarkerContent><span className="block size-3 rounded-full border-[3px] border-foreground bg-background shadow-md" /></MapMarkerContent></MapMarker>)}
      {legs.map((l) => {
        const { Icon, ink, on } = modeOf(l.mode);
        const mid = isStay(l) ? at(l.from) : lines.find((q) => q.l === l)!.pts;
        const [lon, lat] = (isStay(l) ? mid : l.mode === "flight" ? (mid as At[])[32] : [(l.from.lon + l.to.lon) / 2, (l.from.lat + l.to.lat) / 2]) as At;
        return (
          <MapMarker key={l.id} longitude={lon} latitude={lat} label={pill(l)}>
            <MapMarkerContent><button type="button" onClick={() => go(l.id)} className={cn("tap tn flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1.5 text-xs font-semibold whitespace-nowrap shadow-md", on, l.state === "done" && "opacity-70")} style={{ background: ink }}><Icon className="size-3.5" />{pill(l)}</button></MapMarkerContent>
          </MapMarker>
        );
      })}
      {me ? <MapMarker longitude={me.lon} latitude={me.lat} label="You"><MapMarkerContent><span className="block size-4.5 rounded-full border-[3px] border-white bg-primary shadow-[0_0_0_10px_color-mix(in_oklch,var(--primary)_20%,transparent)]" /></MapMarkerContent></MapMarker> : null}
      <MapControls className="pointer-coarse:hidden"><MapControlGroup><MapZoomIn /><MapZoomOut /></MapControlGroup></MapControls>
    </MapView>
  );
}

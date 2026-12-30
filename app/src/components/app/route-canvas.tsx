import * as React from "react";
import { PlaneIcon, TrainFrontIcon } from "lucide-react";
import { splitLine } from "~/util.js";
import { MapControlGroup, MapControls, MapGeoJSON, MapMarker, MapMarkerContent, MapRoute, MapView, MapZoomIn, MapZoomOut } from "@/components/ui/map";
import { cn } from "@/lib/utils";

type At = [number, number];
const ok = (p: any): p is At => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** Quieter than the full street map: one name per place, and no shops, road shields or footpaths. */
export function calm(map: any) {
  for (const { id, type } of map.getStyle().layers) {
    if (/^(poi_|highway-|road_shield|road_one_way|building)/.test(id)) map.setLayoutProperty(id, "visibility", "none");
    else if (type === "symbol" && /^(label_|place_|water_name|airport)/.test(id)) map.setLayoutProperty(id, "text-field", ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]]);
  }
}

const spots = (list: any[]) => ({ type: "FeatureCollection", features: list.map((s) => ({ type: "Feature", geometry: { type: "Point", coordinates: s.at }, properties: { name: s.name || "" } })) });

/** The route on a real map: what's done, what's left, where it is, and every halt. */
export default function RouteCanvas({ opts, label }: { opts: any; label: string }) {
  const line: At[] = (opts.line || []).filter(ok);
  const [done, ahead, split] = opts.done && opts.ahead ? [opts.done, opts.ahead, opts.position] : splitLine(line, opts.fraction ?? 0);
  const at: At = opts.position || split;
  const stops = React.useMemo(() => (opts.stops || []).filter((s: any) => ok(s.at)), [opts.stops]);
  const halts: any = React.useMemo(() => spots(stops.slice(1, -1)), [stops]);
  const flight = opts.mode === "flight";
  const dark = document.documentElement.dataset.theme === "dark"; // by day the land's own colours; by night the app's deep blues
  const Mark = flight ? PlaneIcon : TrainFrontIcon;
  const inbound = opts.inbound;
  const fit = (map: any) => {
    calm(map);
    map.getContainer().querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show"); // credits folded to their (i)
    const all = [...line, ...(ok(inbound?.position) ? [inbound.position] : [])];
    const x = all.map((p) => p[0]);
    const y = all.map((p) => p[1]);
    map.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], { padding: { top: 60, bottom: 44, left: 44, right: 44 }, duration: 0, maxZoom: 9 });
  };
  if (line.length < 2) return null;
  const end = (p: At, name: string | undefined, last: boolean) => (
    <MapMarker latitude={p[1]} longitude={p[0]} label={name}>
      <MapMarkerContent>
        <span className={cn("block size-3.5 rounded-full border-[3px] bg-white shadow-md", last ? "border-primary" : "border-train")} />
      </MapMarkerContent>
    </MapMarker>
  );
  return (
    <MapView
      aria-label={label}
      basemap={dark ? "theme" : "original"}
      className="size-full"
      defaultViewport={{ center: line[Math.floor(line.length / 2)], zoom: 4 }}
      options={{ cooperativeGestures: true, dragRotate: false, pitchWithRotate: false, fadeDuration: 150, attributionControl: { compact: true } }}
      onReady={fit}
    >
      {inbound?.line?.length > 1 ? <MapRoute coordinates={inbound.line} color="var(--muted-foreground)" opacity={0.6} width={2} dashArray={[1, 2]} /> : null}
      {ahead?.length > 1 ? <MapRoute coordinates={ahead} color="var(--muted-foreground)" opacity={0.75} width={3} dashArray={[0.4, 1.8]} /> : null}
      {done?.length > 1 ? <MapRoute coordinates={done} color={flight ? "var(--flight)" : "var(--train)"} width={5} /> : null}
      {halts.features.length ? (
        <MapGeoJSON data={halts} circlePaint={{ "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2, 9, 5], "circle-color": "#ffffff", "circle-stroke-color": "#6b7280", "circle-stroke-width": 1.5 }} />
      ) : null}
      {end(line[0], stops[0]?.name, false)}
      {end(line[line.length - 1], stops[stops.length - 1]?.name, true)}
      {ok(inbound?.position) ? (
        <MapMarker latitude={inbound.position[1]} longitude={inbound.position[0]} rotation={(inbound.trackDeg || 0) - 45} rotationAlignment="map">
          <MapMarkerContent><PlaneIcon className="size-5 fill-muted-foreground text-white" /></MapMarkerContent>
        </MapMarker>
      ) : null}
      {!opts.hideMarker && ok(at) ? (
        <MapMarker latitude={at[1]} longitude={at[0]} rotation={flight && Number.isFinite(opts.trackDeg) ? opts.trackDeg - 45 : 0} rotationAlignment={flight ? "map" : "viewport"}>
          <MapMarkerContent>
            <span className={cn("grid size-9 place-items-center rounded-full text-white shadow-lg ring-3 ring-white", flight ? "bg-flight" : "bg-train")}>
              <Mark className={cn("size-5", flight && "fill-current")} />
            </span>
          </MapMarkerContent>
        </MapMarker>
      ) : null}
      <MapControls className="pointer-coarse:hidden"><MapControlGroup><MapZoomIn /><MapZoomOut /></MapControlGroup></MapControls>
    </MapView>
  );
}

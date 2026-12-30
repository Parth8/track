import * as React from "react";
import { PlaneIcon, TrainFrontIcon } from "lucide-react";
import { MapMarker, MapMarkerContent, MapMarkerLabel, MapRoute, MapView } from "@/components/ui/map";
import { calm } from "@/components/app/route-canvas";
import { cn } from "@/lib/utils";

/** The map under a replay: the whole trip at each end; closer, and with it, on the way. */
export default function ReplayMap({ pts, stops, at, p, flight, from, to, still }: { pts: any[]; stops: any[]; at: any; p: number; flight: boolean; from: string; to: string; still: boolean }) {
  const map = React.useRef<any>(null);
  const cam = React.useRef<any>(null);
  // Over the date line, keep going rather than doubling back round the world
  const line = React.useMemo(() => {
    const out: [number, number][] = [];
    for (const q of pts) {
      const last = out[out.length - 1];
      out.push([last ? q.lon - Math.round((q.lon - last[0]) / 360) * 360 : q.lon, q.lat]);
    }
    return out;
  }, [pts]);
  const lon = line[at.i][0] + (line[at.i + 1][0] - line[at.i][0]) * at.k;
  const here: [number, number] = [lon, at.lat];
  const ready = (m: any) => {
    calm(m);
    map.current = m;
    const [x, y] = [line.map((q) => q[0]), line.map((q) => q[1])];
    cam.current = m.cameraForBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], { padding: { top: 130, bottom: 210, left: 50, right: 50 }, maxZoom: 9 });
  };
  React.useEffect(() => {
    const c = cam.current;
    if (!c || !map.current) return;
    const near = still ? 0 : Math.sin(Math.PI * p) ** 0.6;
    map.current.jumpTo({ center: [c.center.lng * (1 - near) + here[0] * near, c.center.lat * (1 - near) + here[1] * near], zoom: c.zoom + 1.1 * near });
  });
  const next = line[at.i + 1];
  const turn = (Math.atan2((next[0] - line[at.i][0]) * Math.cos((at.lat * Math.PI) / 180), next[1] - line[at.i][1]) * 180) / Math.PI;
  const I = flight ? PlaneIcon : TrainFrontIcon;
  const ends = [[line[0], from], [line[line.length - 1], to]] as [[number, number], string][];
  return (
    <MapView basemap="theme" className="absolute inset-0 size-full rounded-none" defaultViewport={{ center: line[0], zoom: 4 }} options={{ interactive: false, fadeDuration: 0, attributionControl: { compact: true } }} onReady={ready}>
      <MapRoute coordinates={[here, ...line.slice(at.i + 1)]} color="oklch(1 0 0 / 45%)" width={3} dashArray={[0.4, 1.8]} />
      <MapRoute coordinates={[...line.slice(0, at.i + 1), here]} color={flight ? "var(--flight)" : "var(--train)"} width={5} />
      {stops.slice(1, -1).map((s: any) => <MapMarker key={s.name} longitude={s.lon} latitude={s.lat} label={s.name}><MapMarkerContent><span className="block size-2 rounded-full bg-white" /></MapMarkerContent></MapMarker>)}
      {ends.map(([q, name]) => <MapMarker key={name} longitude={q[0]} latitude={q[1]} label={name}><MapMarkerContent><span className="block size-3.5 rounded-full border-[3px] border-primary bg-white shadow-md" /></MapMarkerContent><MapMarkerLabel className="rounded-full bg-background/80 px-2 py-0.5 text-xs font-semibold">{name}</MapMarkerLabel></MapMarker>)}
      <MapMarker longitude={here[0]} latitude={here[1]}><MapMarkerContent><span className={cn("grid size-10 place-items-center rounded-full text-black shadow-[0_0_0_10px_oklch(1_0_0/18%)]", flight ? "bg-flight" : "bg-train")}><I className="size-5 fill-current/20" style={flight ? { rotate: `${turn - 45}deg` } : undefined} /></span></MapMarkerContent></MapMarker>
    </MapView>
  );
}

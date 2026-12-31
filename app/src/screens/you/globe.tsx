import * as React from "react";
import { inYear, noList, tripRoutes } from "~/places.js";
import { ExpandIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Years } from "@/components/app/years";
import { toast } from "@/components/app/toast";

/** Every past trip as an arc between its two real places. Drawn again only when the places change. */
export function Globe({ past: all, year, pick }: { past: any[]; year: string; pick: (y: string) => void }) {
  const past = React.useMemo(() => inYear(all, year), [all, year]);
  const [got, set] = React.useState<{ routes: any[]; missing: number; unknown: string[]; lost?: boolean } | null>(null);
  const [tries, again] = React.useReducer((n: number) => n + 1, 0);
  const box = React.useRef<HTMLDivElement>(null);
  const key = got ? JSON.stringify(got.routes) : "";
  React.useEffect(() => {
    let on = true;
    Promise.all([tripRoutes(past), noList(past)]).then(([r, lost]: any[]) => on && set({ ...r, lost }));
    return () => void (on = false);
  }, [past, tries]);
  React.useEffect(() => {
    if (!got?.lost) return;
    addEventListener("online", again);
    return () => removeEventListener("online", again);
  }, [got?.lost]);
  React.useEffect(() => {
    if (!got?.routes.length || !box.current) return;
    const n = got.routes.length;
    let g: any;
    let gone = false;
    import("~/globe.js").then(({ globe }) => {
      if (gone) return;
      g = globe(got.routes, { label: `A globe with your ${n} route${n === 1 ? "" : "s"} drawn on it`, ink: { sea: "--globe-sea", land: "--globe-land", train: "--band-5", flight: "--band-2" } });
      box.current?.replaceChildren(g.el);
    }, () => {});
    return () => ((gone = true), g?.destroy());
  }, [key]);
  if (!got || (!got.routes.length && !inYear(all, "all").length)) return null;
  const n = got.routes.length;
  const kinds = new Set(got.routes.map((r) => r.kind));
  const trips = `${n} route${n === 1 ? "" : "s"}, on the earth as it's lit right now`;
  return (
    <Card data-theme="dark" role="region" aria-label="Your travel globe" className="relative h-[clamp(26rem,118vw,34rem)] justify-between gap-0 overflow-hidden rounded-3xl border-0 bg-[#04060d] p-5 text-white shadow-none ring-0">
      <div ref={box} className="absolute inset-0 [&_canvas]:size-full [&_canvas]:cursor-grab [&_canvas]:touch-pan-y [&_canvas]:active:cursor-grabbing [&>div]:size-full" />
      <div className="pointer-events-none relative">
        <h2 className="poster text-3xl">Your travel globe</h2>
        <p className="text-sm text-white/75">{n ? trips : "No routes to draw here"}</p>
        <Years dark past={all} year={year} onChange={pick} className="pointer-events-auto mt-3" />
      </div>
      <div className="pointer-events-none relative flex flex-wrap items-end justify-between gap-3">
        <div className="text-sm text-white/85">
          {kinds.size > 1 ? <p className="flex gap-4 font-medium"><span className="flex items-center gap-2"><i aria-hidden className="size-2.5 rounded-full bg-[var(--band-5)]" />Trains</span><span className="flex items-center gap-2"><i aria-hidden className="size-2.5 rounded-full bg-[var(--band-2)]" />Flights</span></p> : null}
          {got.lost ? <p className="mt-1 max-w-56 text-[0.8125rem] text-white/70">Your flights need a connection to be drawn the first time.</p> : got.missing ? <p className="mt-1 max-w-56 text-[0.8125rem] text-white/70">{got.missing} trip{got.missing === 1 ? " isn't" : "s aren't"} drawn. Track's map doesn't have {got.unknown.slice(0, 2).join(" or ")}{got.unknown.length > 2 ? `, and ${got.unknown.length - 2} more` : ""}.</p> : null}
        </div>
        {n ? <Button size="lg" className="pointer-events-auto h-11 rounded-full border-0 bg-white/15 bg-none px-5 font-semibold text-white backdrop-blur-xl hover:bg-white/25" onClick={() => import("./earth").then((m) => m.openTravels(all, year), () => toast("The 3D globe needs a connection the first time."))}><ExpandIcon />See it in 3D</Button> : null}
      </div>
    </Card>
  );
}

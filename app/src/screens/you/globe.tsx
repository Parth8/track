import * as React from "react";
import { tripRoutes } from "~/places.js";
import { ExpandIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/app/bits";
import { toast } from "@/components/app/toast";

/** Every past trip as an arc between its two real places. Drawn again only when the places change. */
export function Globe({ past }: { past: any[] }) {
  const [got, set] = React.useState<{ routes: any[]; missing: number } | null>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const key = got ? JSON.stringify(got.routes) : "";
  const ids = past.map((j) => j.id).join();
  React.useEffect(() => {
    let on = true;
    tripRoutes(past).then((r: any) => on && set(r));
    return () => void (on = false);
  }, [ids]);
  React.useEffect(() => {
    if (!got?.routes.length || !box.current) return;
    const n = got.routes.length;
    let g: any;
    let gone = false;
    import("~/globe.js").then(({ globe }) => {
      if (gone) return;
      g = globe(got.routes, { label: `A globe with your ${n} route${n === 1 ? "" : "s"} drawn on it`, ink: { sea: "--globe-sea", land: "--globe-land", train: "--train", flight: "--primary" } });
      box.current?.replaceChildren(g.el);
    }, () => {});
    return () => ((gone = true), g?.destroy());
  }, [key]);
  if (!got?.routes.length) return null;
  const n = got.routes.length;
  const kinds = new Set(got.routes.map((r) => r.kind));
  return (
    <Panel role="region" aria-label="Your travel globe" className="gap-0">
      <h2 className="text-lg font-bold tracking-tight">Your travel globe</h2>
      <p className="text-sm text-muted-foreground">{n} route{n === 1 ? "" : "s"}. Drag to spin.</p>
      <div ref={box} className="mx-auto my-3 aspect-square w-full max-w-md [&_canvas]:size-full [&_canvas]:cursor-grab [&_canvas]:touch-pan-y [&>div]:size-full" />
      <Button variant="secondary" size="lg" className="mb-3 w-full" onClick={() => import("./earth").then((m) => m.openEarth(got.routes), () => toast("The 3D globe needs a connection the first time."))}><ExpandIcon />See it in 3D</Button>
      {kinds.size > 1 ? <p className="flex justify-center gap-5 text-sm"><span className="flex items-center gap-2"><i aria-hidden className="size-2.5 rounded-full bg-train" />Trains</span><span className="flex items-center gap-2"><i aria-hidden className="size-2.5 rounded-full bg-primary" />Flights</span></p> : null}
      {got.missing ? <p className="mt-2 text-center text-[0.8125rem] text-muted-foreground">{got.missing} trip{got.missing === 1 ? " isn't" : "s aren't"} drawn: Track hasn't read where {got.missing === 1 ? "its stations are" : "their stations are"} yet.</p> : null}
    </Panel>
  );
}

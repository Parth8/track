import * as React from "react";
import { ExpandIcon } from "lucide-react";
import { clock } from "~/util.js";
import { deviceZone } from "~/zones.js";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "./toast";
import { Skeleton } from "@/components/ui/skeleton";
import { Panel } from "./bits";

const Canvas = React.lazy(() => import("./route-canvas"));

/** The live map: loaded when it comes near the view, then kept, so a refresh moves the marker and never flickers. */
export function RouteMap({ opts, label, badge, live, note, tall, earth, seen }: { /** Its name on the 3D earth */ earth: string; /** When it was where the marker is */ seen?: string | null;  opts: any; label: string; badge: string; live?: boolean; note?: string | null; tall?: boolean }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (io.disconnect(), setNear(true)), { rootMargin: "200px" });
    io.observe(box.current!);
    return () => io.disconnect();
  }, []);
  const wait = <Skeleton className="size-full rounded-none" />;
  return (
    <Panel className="gap-0 overflow-hidden p-0">
      <div ref={box} className={cn("relative", tall ? "h-80" : "h-64")}>
        {near ? <Offline><React.Suspense fallback={wait}><Canvas opts={opts} label={label} /></React.Suspense></Offline> : wait}
        <Badge variant="secondary" className="glass absolute top-3 left-3 z-10 text-foreground">
          <span className={cn("size-2 rounded-full", live ? "animate-pulse bg-success" : "bg-muted-foreground/60")} />
          {badge}
        </Badge>
        <Button size="sm" variant="secondary" aria-label="See it on the 3D earth" className="glass tap absolute top-2.5 right-3 z-10 h-8 rounded-full text-foreground" onClick={() => import("@/screens/you/earth").then((m) => m.openMap(opts, opts.mode, earth, seen ? `${badge}, ${clock(seen, deviceZone())}` : badge), () => toast("The 3D earth needs a connection the first time."))}><ExpandIcon />3D</Button>
      </div>
      {note ? <p className="px-5 py-3 text-[0.8125rem] text-muted-foreground">{note}</p> : null}
    </Panel>
  );
}

/** The map's own code couldn't be fetched: the rest of the page still stands. */
class Offline extends React.Component<{ children: React.ReactNode }, { lost: boolean }> {
  state = { lost: false };
  static getDerivedStateFromError() {
    return { lost: true };
  }
  render() {
    return this.state.lost ? <p className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">The map could not load. Everything else is up to date.</p> : this.props.children;
  }
}

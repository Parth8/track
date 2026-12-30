import * as React from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Panel } from "./bits";

const Canvas = React.lazy(() => import("./route-canvas"));

/** The live map: loaded when it comes near the view, then kept, so a refresh moves the marker and never flickers. */
export function RouteMap({ opts, label, badge, live, note, tall }: { opts: any; label: string; badge: string; live?: boolean; note?: string | null; tall?: boolean }) {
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

import * as React from "react";
import { MotionConfig } from "motion/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { Presenter } from "@/components/app/present";
import { Island } from "@/components/app/island";
import { Page } from "@/components/app/screen";
import { toast } from "@/components/app/toast";
import { TabBar } from "@/components/app/tabbar";
import { type Route, useRoute } from "@/lib/router";
import { Today } from "@/screens/today";

/** Every screen but Today is fetched when it's first opened, then kept. */
const Status = React.lazy(() => import("@/screens/status").then((m) => ({ default: m.Status })));
const Search = React.lazy(() => import("@/screens/search/form").then((m) => ({ default: m.Search })));
const Results = React.lazy(() => import("@/screens/search/results").then((m) => ({ default: m.Results })));
const Plane = React.lazy(() => import("@/screens/search/plane").then((m) => ({ default: m.Plane })));
const You = React.lazy(() => import("@/screens/you").then((m) => ({ default: m.You })));
const Ask = React.lazy(() => import("@/screens/ask").then((m) => ({ default: m.Ask })));
const Plans = React.lazy(() => import("@/screens/plans").then((m) => ({ default: m.Plans })));
const Trips = React.lazy(() => import("@/screens/trips").then((m) => ({ default: m.Trips })));

function Screen({ r }: { r: Route }) {
  switch (r.screen) {
    case "status": return <Status key={`${r.mode}|${r.no}|${r.date}`} />;
    case "journeys": return <Trips />;
    case "search": return <Search />;
    case "results": return <Results key={`${r.mode}|${r.from}|${r.to}|${r.date}`} />;
    case "plane": return <Plane key={r.reg} />;
    case "profile": return <You />;
    case "ask": return <Ask />;
    case "plans": return <Plans />;
    default: return <Today />;
  }
}

export function App() {
  const r = useRoute();
  React.useEffect(() => {
    const name = ({ home: "Track a train or flight", journeys: "Trips · Track", search: "Search · Track", profile: "You · Track", ask: "Ask Track" } as Record<string, string>)[r.screen];
    if (name) document.title = name;
  }, [r.screen]);
  React.useEffect(() => void (r.badDate && toast("That link's date didn't look right, so this is today.")), [r.badDate, r.no]);
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <div className="lg:pl-24"><React.Suspense fallback={<Page title="">{null}</Page>}><Screen r={r} /></React.Suspense></div>
        <Island />
        <TabBar />
        <Presenter />
        <Toaster position="bottom-center" offset="calc(var(--tabbar) + 1.25rem + env(safe-area-inset-bottom))" mobileOffset={{ bottom: "calc(var(--tabbar) + 1.25rem + env(safe-area-inset-bottom))" }} />
      </TooltipProvider>
    </MotionConfig>
  );
}

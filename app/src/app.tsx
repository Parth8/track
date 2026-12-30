import * as React from "react";
import { MotionConfig } from "motion/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { Presenter } from "@/components/app/present";
import { Page } from "@/components/app/screen";
import { TabBar } from "@/components/app/tabbar";
import { useRoute } from "@/lib/router";
import { Today } from "@/screens/today";

/** Every screen but Today is fetched when it's first opened, then kept. */
const Status = React.lazy(() => import("@/screens/status").then((m) => ({ default: m.Status })));
const Trips = React.lazy(() => import("@/screens/trips").then((m) => ({ default: m.Trips })));

export function App() {
  const r = useRoute();
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <div className="lg:pl-24"><React.Suspense fallback={<Page title="">{null}</Page>}>{r.screen === "status" ? <Status key={`${r.mode}|${r.no}|${r.date}`} /> : r.screen === "journeys" ? <Trips /> : r.screen === "home" ? <Today /> : <Page title="Track">{null}</Page>}</React.Suspense></div>
        <TabBar />
        <Presenter />
        <Toaster position="top-center" offset="max(1rem, env(safe-area-inset-top))" />
      </TooltipProvider>
    </MotionConfig>
  );
}

import * as React from "react";
import { MotionConfig } from "motion/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { Presenter } from "@/components/app/present";
import { Page } from "@/components/app/screen";
import { TabBar } from "@/components/app/tabbar";
import { useRoute } from "@/lib/router";
import { Status } from "@/screens/status";

export function App() {
  const r = useRoute();
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <div className="lg:pl-24">{r.screen === "status" ? <Status key={`${r.mode}|${r.no}|${r.date}`} /> : <Page title="Track">{null}</Page>}</div>
        <TabBar />
        <Presenter />
        <Toaster position="top-center" offset="max(1rem, env(safe-area-inset-top))" />
      </TooltipProvider>
    </MotionConfig>
  );
}

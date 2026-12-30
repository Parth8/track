import * as React from "react";
import { Card } from "@/components/ui/card";
import { Scene, type Place } from "./scene";

/** Nothing here yet: somewhere worth going, what will be here, and how to start. */
export const Blank = ({ scene, title, text, children }: { scene: Place; title: string; text: string; children?: React.ReactNode }) => (
  <Card className="gap-0 overflow-hidden rounded-3xl border-0 p-0 shadow-[0_10px_28px_-6px_oklch(0.3_0.06_262/14%)]">
    <Scene of={scene} className="relative h-44" />
    <div className="p-6">
      <h2 className="poster text-3xl text-balance">{title}</h2>
      <p className="mt-1.5 text-muted-foreground">{text}</p>
      {children ? <div className="mt-5 flex flex-wrap gap-2">{children}</div> : null}
    </div>
  </Card>
);

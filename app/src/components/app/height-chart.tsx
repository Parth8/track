import * as React from "react";
import { Area, AreaChart, ReferenceDot, XAxis, YAxis } from "recharts";
import { ChartContainer } from "@/components/ui/chart";

type P = { at: number; ft: number };
/** Height through the flight. Drag along it to read any moment. */
export function HeightChart({ pts, top, until, read, idle }: { pts: P[]; top: number; until: number | null; read: (p: P) => string; idle: string; title?: string }) {
  const [on, set] = React.useState<number | null>(null);
  const last = pts[pts.length - 1];
  return (
    <div>
      <ChartContainer config={{ ft: { label: "Height", color: "var(--flight)" } }} className="aspect-auto h-28 w-full touch-pan-y" role="img" aria-label={`Height through the flight, up to ${Math.round(top).toLocaleString("en-US")} feet`}>
        <AreaChart data={pts} margin={{ top: 10, right: 8, left: 8, bottom: 0 }} onMouseMove={(e: any) => set(e?.activeTooltipIndex != null ? Number(e.activeTooltipIndex) : null)} onMouseLeave={() => set(null)}>
          <defs><linearGradient id="climb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--color-ft)" stopOpacity={0.5} /><stop offset="1" stopColor="var(--color-ft)" stopOpacity={0.04} /></linearGradient></defs>
          <XAxis dataKey="at" type="number" hide domain={[pts[0].at, until && until > last.at ? until : last.at]} />
          <YAxis hide domain={[0, Math.max(top, 10000)]} />
          <Area dataKey="ft" type="monotone" stroke="var(--color-ft)" strokeWidth={2.5} fill="url(#climb)" />
          {until ? <ReferenceDot x={last.at} y={last.ft} r={5} fill="var(--color-ft)" stroke="var(--card)" strokeWidth={2} /> : null}
        </AreaChart>
      </ChartContainer>
      <p role="status" className="tn text-[0.8125rem] text-muted-foreground">{on != null && pts[on] ? read(pts[on]) : idle}</p>
    </div>
  );
}

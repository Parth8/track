import * as React from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, XAxis, YAxis } from "recharts";
import { delayTone } from "~/util.js";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";

const config = { value: { label: "Delay", color: "var(--chart-1)" } } satisfies ChartConfig;
const fill = (min: number | null, cancelled?: boolean) => (cancelled ? "var(--destructive)" : ({ ok: "var(--success)", early: "var(--success)", late: "var(--warning)", bad: "var(--destructive)" } as any)[delayTone(min) || ""] || "var(--muted-foreground)");

export type DelayRow = { label: string; value: number | null; cancelled?: boolean; spoken: string };

/** A bar a day, up for late and down for early; the dashed line is the usual delay. Tap one to read it. */
export function DelayBars({ rows, usual, label }: { rows: DelayRow[]; usual?: number | null; label: string }) {
  const [on, set] = React.useState<number | null>(null);
  const top = Math.max(15, ...rows.map((r) => r.value ?? 0));
  const data = rows.map((r) => ({ ...r, show: r.cancelled ? top : r.value }));
  return (
    <div>
      <ChartContainer config={config} className="aspect-auto h-32 w-full" role="img" aria-label={label}>
        <BarChart data={data} margin={{ top: 6, right: 0, left: 0, bottom: 0 }} onClick={(e: any) => e?.activeTooltipIndex != null && set(Number(e.activeTooltipIndex))}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
          <YAxis width={30} tickLine={false} axisLine={false} tickCount={3} domain={[(min: number) => Math.min(0, min), top]} />
          <ReferenceLine y={0} stroke="var(--border)" />
          {usual != null ? <ReferenceLine y={usual} stroke="var(--muted-foreground)" strokeDasharray="4 4" /> : null}
          <Bar dataKey="show" radius={6} maxBarSize={34} minPointSize={3}>
            {data.map((r, i) => (
              <Cell key={i} fill={r.cancelled ? "var(--danger-soft)" : fill(r.value)} {...(r.cancelled ? { stroke: "var(--destructive)", strokeDasharray: "3 3" } : {})} fillOpacity={on == null || on === i ? 1 : 0.35} />
            ))}
          </Bar>
        </BarChart>
      </ChartContainer>
      <p role="status" className="tn mt-1 text-sm text-muted-foreground">{on == null ? "Tap a day to see it." : rows[on]?.spoken}</p>
      <ul className="sr-only">{rows.map((r, i) => <li key={i}>{r.spoken}</li>)}</ul>
    </div>
  );
}

/** How a delay has moved along the route so far. */
export function DelayLine({ points, label }: { points: { label: string; km: number; value: number | null }[]; label: string }) {
  const data = points.filter((p) => p.value != null);
  return (
    <ChartContainer config={config} className="aspect-auto h-32 w-full" role="img" aria-label={label}>
      <AreaChart data={data} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="delay" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-value)" stopOpacity={0.45} />
            <stop offset="1" stopColor="var(--color-value)" stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={60} />
        <YAxis width={30} tickLine={false} axisLine={false} tickCount={3} domain={[(m: number) => Math.min(0, m), (m: number) => Math.max(15, m)]} />
        <Area dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={2.5} fill="url(#delay)" dot={{ r: 2.5, fill: "var(--card)", strokeWidth: 2 }} />
      </AreaChart>
    </ChartContainer>
  );
}

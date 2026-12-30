import { cn } from "@/lib/utils";

/** What goes by the window, along the foot of a status page's sky. It moves only while the trip does. */
export function Passing({ of, moving }: { of: "land" | "clouds"; moving: boolean }) {
  const layer = (n: number, d: string, seconds: number, h: number) => (
    <svg key={n} viewBox="0 0 1200 100" preserveAspectRatio="none" className={cn("absolute bottom-0 left-0 w-[1200px] max-w-none", moving && "pass-by")} style={{ height: h, animationDuration: `${seconds}s` }}>
      {[0, 600].map((x) => <path key={x} d={d} transform={`translate(${x} 0)`} fill={`var(--sc-${n})`} />)}
    </svg>
  );
  return (
    <div aria-hidden className={cn(of === "clouds" ? "scene-clouds" : "scene-pass", "pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-24 overflow-hidden")}>
      {of === "land" ? [
        layer(1, "M0 60C60 30 120 20 180 40S300 80 360 60 480 10 540 30 590 62 600 60V100H0z", 60, 92),
        layer(2, "M0 50C80 20 140 40 220 60S360 30 430 24 560 54 600 50V100H0z", 34, 66),
        layer(3, "M0 60C50 40 130 30 200 56S340 84 420 58 540 50 600 60V100H0z", 17, 40),
      ] : [
        layer(1, "M0 74a30 26 0 0 1 48-30 44 40 0 0 1 82-6 34 30 0 0 1 56 26 90 90 0 0 1 60 4 40 38 0 0 1 76-20 34 34 0 0 1 60 16 60 60 0 0 1 70 2 36 34 0 0 1 72-14 30 30 0 0 1 76 22V100H0z", 52, 88),
        layer(2, "M0 60a50 40 0 0 1 90-20 60 50 0 0 1 110 10 60 40 0 0 1 100 0 50 44 0 0 1 96-10 70 50 0 0 1 114 14 40 30 0 0 1 90 6V100H0z", 26, 56),
      ]}
    </div>
  );
}

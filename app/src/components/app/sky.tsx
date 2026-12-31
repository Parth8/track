import * as React from "react";
import { sunAt } from "~/sun.js";
import { MeshGradient } from "@/components/ui/mesh-gradient";
import { Starfield } from "@/components/ui/starfield";
import { cn } from "@/lib/utils";

/**
 * The sky over a place at a moment, from where the sun really is there: soft gold at sunrise, open
 * blue at noon, apricot before sunset, deep blue with stars at night. `ink` says what reads on it.
 */
type Light = "dawn" | "day" | "golden" | "dusk" | "night";
const SKIES: Record<Light, { colors: string[]; ink: "light" | "dark" }> = {
  dawn: { colors: ["#ffd9a8", "#ffb8a3", "#bfe3ff", "#fff0c9"], ink: "light" },
  day: { colors: ["#8fd3ff", "#c9ecff", "#fff3cf", "#a9e4f5"], ink: "light" },
  golden: { colors: ["#ffc27a", "#ff9f80", "#ffe39a", "#a8d8ff"], ink: "light" },
  dusk: { colors: ["#17306e", "#2b4b9b", "#8e3f5e", "#0f2150"], ink: "dark" },
  night: { colors: ["#0a1a44", "#123069", "#1b4a86", "#081230"], ink: "dark" },
};

export function lightAt(ms: number, lat?: number | null, lon?: number | null): Light {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    const h = new Date(ms).getHours(); // no place to go by: the phone's own clock
    return h < 5 || h >= 20 ? "night" : h < 8 ? "dawn" : h < 16 ? "day" : h < 19 ? "golden" : "dusk";
  }
  const alt = sunAt(ms, lat!, lon!).alt;
  const rising = sunAt(ms + 600000, lat!, lon!).alt > alt;
  return alt < -8 ? "night" : alt < 0 ? (rising ? "dawn" : "dusk") : alt < 14 ? (rising ? "dawn" : "golden") : "day";
}

/** `still`: painted, not moving; for a pass mid-flip or a small tile. */
export function Sky({ at, lat, lon, still, className, children, ...rest }: { at: number; lat?: number | null; lon?: number | null; still?: boolean } & React.ComponentProps<"section">) {
  const light = lightAt(at, lat, lon);
  const sky = SKIES[light];
  const [a, b, c, d] = sky.colors;
  const wash = `radial-gradient(90% 80% at 100% 90%, ${c}, transparent 70%), radial-gradient(80% 90% at 0% 0%, ${b}, transparent 65%), radial-gradient(70% 80% at 85% 0%, ${d}, transparent 70%), ${a}`;
  return (
    // Its own ink, whatever the page's theme: dark words on a bright sky, light ones on a deep one
    <section data-theme={sky.ink} data-sky={light} style={{ background: wash }} className={cn("relative isolate overflow-hidden rounded-3xl text-foreground shadow-[0_12px_40px_-12px_oklch(0.3_0.08_255/35%)]", className)} {...rest}>
      {still ? null : <MeshGradient aria-hidden key={light} colors={sky.colors} contrast={0.5} drift={0.7} speed={0.5} quality={0.5} interactive={false} fallback={wash} className="absolute inset-0 -z-10 size-full" />}
      {!still && (light === "night" || light === "dusk") ? <Starfield aria-hidden color="#ffffff" density={0.5} speed={0.3} quality={0.75} interactive={false} opacity={light === "night" ? 0.9 : 0.45} fallback="none" className="absolute inset-0 -z-10 size-full" /> : null}
      {children}
    </section>
  );
}
/** A pill that sits on the sky. */
export const onSky = "rounded-full bg-white/55 px-3 py-1 text-[0.8125rem] font-semibold backdrop-blur-md in-data-[theme=dark]:bg-white/15";

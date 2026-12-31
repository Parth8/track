import { type LucideIcon } from "lucide-react";
import { Ribbon } from "./scene";
import { cn } from "@/lib/utils";

export type Tile = { Icon: LucideIcon; value: React.ReactNode; label: string; tone?: keyof typeof TONE; /** The one that leads */ big?: boolean } | null | false | undefined;
const TONE = {
  plain: "bg-secondary/70 [&_svg]:text-link", train: "hue-train", flight: "hue-flight", journey: "hue-journey", good: "hue-aurora", track: "hue-ask", you: "hue-sun",
};
/** Facts in small tiles: the figure first, what it is under it. */
export function Tiles({ list }: { list: Tile[] }) {
  const l = list.filter(Boolean) as Exclude<Tile, null | false | undefined>[];
  if (!l.length) return null;
  return (
    <ul className={cn("grid grid-cols-2 sm:grid-cols-3", l.some((t) => t.tone && t.tone !== "plain") ? "gap-4 lg:grid-cols-2" : "gap-3")}>
      {l.map(({ Icon, value, label, tone = "plain", big }, i) => (
        <li key={label} className={cn(big && "relative isolate col-span-2 overflow-hidden sm:col-span-3 lg:col-span-2", i === l.length - 1 && (l.length % 2 === 1) !== !!l[0].big && "max-sm:col-span-2", i === l.length - 1 && (l.length - (l[0].big ? 1 : 0)) % 3 === 2 && "sm:col-span-2", tone !== "plain" && i === l.length - 1 && ((l.length - (l[0].big ? 1 : 0)) % 2 ? "lg:col-span-2" : "lg:col-span-1"), "flex min-w-0 flex-col rounded-3xl", tone === "plain" ? "p-4" : big ? "min-h-44 p-5" : "min-h-36 p-5", TONE[tone], tone !== "plain" && !big && "hue-soft")}>
          {big ? <Ribbon className="opacity-90 inset-y-0 right-0 -z-10 h-full w-2/3" /> : null}{tone === "plain" ? <Icon aria-hidden className="size-5" /> : <span aria-hidden className={"sticker mb-auto size-10! rounded-xl! [&>svg]:size-5!"}><Icon /></span>}
          <b className={cn("mt-2 block", tone === "plain" ? "tn text-[min(1.5rem,5.6vw)] leading-tight font-bold tracking-tight" : "poster pt-1 text-[1.75rem] leading-tight", big && "text-7xl leading-none")}>{value}</b>
          <span className="block text-sm leading-snug font-medium">{label}</span>
        </li>
      ))}
    </ul>
  );
}

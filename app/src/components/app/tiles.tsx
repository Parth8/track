import { type LucideIcon } from "lucide-react";
import { Ribbon } from "./scene";
import { cn } from "@/lib/utils";

export type Tile = { Icon: LucideIcon; value: React.ReactNode; label: string; tone?: keyof typeof TONE; /** The one that leads */ big?: boolean } | null | false | undefined;
const TONE = {
  plain: "bg-secondary/70 [&_svg]:text-link", train: "hue-train", flight: "hue-flight", journey: "hue-journey", good: "hue-journey", track: "hue-ask", you: "hue-sun",
};
/** Facts in small tiles: the figure first, what it is under it. */
export function Tiles({ list }: { list: Tile[] }) {
  const l = list.filter(Boolean) as Exclude<Tile, null | false | undefined>[];
  if (!l.length) return null;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {l.map(({ Icon, value, label, tone = "plain", big }, i) => (
        <li key={label} className={cn(big && "relative isolate overflow-hidden min-h-40 flex flex-col justify-end col-span-2 sm:col-span-3", i === l.length - 1 && (l.length % 2 === 1) !== !!l[0].big && "max-sm:col-span-2", "min-w-0 rounded-3xl p-4", TONE[tone])}>
          {big ? <Ribbon className="inset-0 -z-10 size-full" /> : null}{tone === "plain" ? <Icon aria-hidden className="size-5" /> : <span aria-hidden className={cn("sticker", big ? "mb-1" : "size-9! rounded-xl! [&>svg]:size-4.5!")}><Icon /></span>}
          <b className={cn("mt-2 block", tone === "plain" ? "tn text-2xl leading-tight font-bold tracking-tight" : "poster text-[1.75rem] leading-tight", big && "text-7xl leading-none")}>{value}</b>
          <span className="block text-sm leading-snug font-medium opacity-85">{label}</span>
        </li>
      ))}
    </ul>
  );
}

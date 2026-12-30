import { type LucideIcon } from "lucide-react";

export type Tile = { Icon: LucideIcon; value: React.ReactNode; label: string } | null | false | undefined;
/** Facts in small tiles: the figure first, what it is under it. */
export function Tiles({ list }: { list: Tile[] }) {
  const l = list.filter(Boolean) as Exclude<Tile, null | false | undefined>[];
  if (!l.length) return null;
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {l.map(({ Icon, value, label }) => (
        <li key={label} className="max-sm:last:odd:col-span-2 min-w-0 rounded-2xl bg-secondary/70 p-3.5">
          <Icon aria-hidden className="size-5 text-primary" />
          <b className="tn mt-2 block text-lg leading-snug font-bold tracking-tight">{value}</b>
          <span className="block text-[0.8125rem] leading-snug text-muted-foreground">{label}</span>
        </li>
      ))}
    </ul>
  );
}

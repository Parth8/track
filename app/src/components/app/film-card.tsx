import { PlayIcon } from "lucide-react";
import { latestYear } from "~/places.js";
import { openYear } from "@/screens/you/open-year";
import { TrackMark } from "./bands";

/** Your latest year, as a film: the way in to it. */
export function Film({ past }: { past: any[] }) {
  const year = latestYear(past);
  if (!year) return null;
  const n = past.filter((j: any) => String(j.startDate || j.dep).startsWith(year)).length;
  return (
  <button type="button" onClick={() => openYear(year)} aria-label={`Play your ${year} in travel, a film of your trips`} className="press relative isolate flex h-56 [mask-image:linear-gradient(#000,#000)] w-full items-end overflow-hidden rounded-3xl bg-[#0d1033] p-5 text-left text-white outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60">
    <TrackMark className="absolute -top-14 -right-10 size-80 overflow-visible sc-sway" />
    <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#0d1033] via-[#0d1033]/45 to-transparent" />
    <span className="relative min-w-0 flex-1"><b className="block poster text-[2.5rem] leading-[1.05] text-balance">Your {year} in travel</b><span className="mt-2 block text-white/75">{n} trip{n === 1 ? "" : "s"}, as a film to watch and share</span></span>
    <span aria-hidden className="relative grid size-12 shrink-0 place-items-center rounded-full bg-white text-[#0d1033]"><PlayIcon className="size-5 fill-current" /></span>
  </button>
);
}

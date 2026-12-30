import * as React from "react";
import { PlaneIcon } from "lucide-react";
import { airlineLogo } from "~/airline.js";
import { cn } from "@/lib/utils";

/** An airline's logo on a white tile, or a plane when there's none we're sure of. Always beside its name. */
export function AirlineLogo({ no, day, className }: { no: string; day?: string; className?: string }) {
  const src = airlineLogo(no, day);
  const [lost, set] = React.useState(false);
  return (
    <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-white text-[#1b5fd9] ring-1 ring-black/6 ring-inset", className)}>
      {src && !lost ? <img src={`/${src}`} alt="" width={132} height={132} decoding="async" className="size-full object-contain p-[12%]" onError={() => set(true)} /> : <PlaneIcon className="size-1/2 fill-current" />}
    </span>
  );
}

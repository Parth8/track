import * as React from "react";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { useNow } from "@/lib/store";

/** Words with their numbers rolling as they change: "2h 05m 12s". Read out once, plainly. */
export const Rolling = ({ text }: { text: string }) => (
  <span className="tn whitespace-nowrap">
    <span className="sr-only">{text}</span>
    <span aria-hidden>
      {text.split(/(\d+)/).map((p, i) => (/^\d+$/.test(p) ? <SlidingNumber key={i} value={Number(p)} pad={p.length} duration={450} /> : p.trim() ? <small key={i} className="mr-[0.18em] ml-[0.04em] text-[0.45em] font-semibold tracking-normal">{p.trim()}</small> : null))}
    </span>
  </span>
);
export function Ticking({ say }: { say: (now: number) => string }) {
  const now = useNow(1000);
  return <Rolling text={say(now)} />;
}

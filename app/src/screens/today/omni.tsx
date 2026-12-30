import * as React from "react";
import { ArrowRightIcon, SearchIcon } from "lucide-react";
import { motion, useAnimationControls } from "motion/react";
import { isParcel } from "~/move.js";
import { todayIn } from "~/util.js";
import { deviceZone } from "~/zones.js";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { readOmni, readTrackLink } from "@/lib/omni";
import { takeParcel } from "@/lib/parcel";
import { navigate, today } from "@/lib/router";
import { openAdd } from "@/lib/sheets";
import { railFirst } from "@/lib/store";

/** One box for anything: a train, a flight, a PNR, a plane, a link someone sent, or a question. */
export function Omni() {
  const rail = railFirst();
  const usual = rail ? "Train, flight or PNR" : "Flight number";
  const [v, set] = React.useState("");
  const [hint, setHint] = React.useState(usual);
  const [error, fail] = React.useState("");
  const box = React.useRef<HTMLInputElement>(null);
  const shake = useAnimationControls();

  /** A link to a trip, or trips carried from the old address: taken as it is. */
  const taken = (text: string) => {
    if (isParcel(text)) return void takeParcel(text), true;
    const to = readTrackLink(text);
    if (to?.hash) location.assign(`/?v=journey${to.hash}`); // the whole journey is in the link itself
    else if (to) navigate(to);
    return !!to;
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (taken(v)) return set("");
    const q = readOmni(v);
    if ("error" in q) {
      if (/[a-z]{3,}.*\s.*[a-z]{2,}/i.test(v)) return navigate({ v: "ask", q: v.trim() }); // a question in words
      fail(q.error);
      shake.start({ x: [0, -8, 7, -5, 3, 0], transition: { duration: 0.4 } });
      return box.current?.focus();
    }
    box.current?.blur();
    if (q.kind === "pnr") return openAdd(null, { kind: "train", pnr: q.pnr });
    if (q.kind === "plane") return navigate({ m: "flight", reg: q.reg });
    navigate({ m: q.kind, no: q.no, d: q.kind === "train" ? today() : todayIn(deviceZone()) });
  };
  const examples = [rail && "12786", "6E 6254", rail && "PNR", "VT-IIK"].filter(Boolean) as string[];
  return (
    <motion.form role="search" noValidate onSubmit={submit} animate={shake} className="flex flex-col gap-3">
      <InputGroup className="h-14 rounded-full border-transparent bg-card pl-1 shadow-[0_8px_24px_oklch(0.3_0.04_262/7%)] dark:border-border dark:shadow-none">
        <InputGroupAddon><SearchIcon className="size-5" /></InputGroupAddon>
        <InputGroupInput
          ref={box} value={v} placeholder={hint} aria-label="Train number, flight number, PNR or plane registration" aria-invalid={!!error} aria-describedby={error ? "omni-error" : undefined}
          autoComplete="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="go" className="h-full text-[1.0625rem]"
          onChange={(e) => (set(e.target.value), fail(""))}
          onPaste={(e) => taken(e.clipboardData.getData("text")) && (e.preventDefault(), set(""), box.current?.blur())}
        />
        <InputGroupAddon align="inline-end" className="pr-2!">
          <InputGroupButton type="submit" size="icon-sm" variant="default" aria-label="Look it up" className="tap size-10 rounded-full"><ArrowRightIcon className="size-5" /></InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {error ? <p id="omni-error" role="alert" className="px-4 text-sm font-medium text-danger-foreground">{error}</p> : null}
      <div role="group" aria-label="Examples" className="flex flex-wrap gap-2 px-1">
        {examples.map((x) => (
          <Button key={x} type="button" size="sm" variant="secondary" className="tn rounded-full" onClick={() => (set(x === "PNR" ? "" : x), setHint(x === "PNR" ? "Your 10-digit PNR" : usual), fail(""), box.current?.focus())}>{x}</Button>
        ))}
      </div>
    </motion.form>
  );
}

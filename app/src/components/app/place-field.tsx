import * as React from "react";
import { XIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { Command as Cmdk } from "cmdk";
import { cn } from "@/lib/utils";

export type Place = { code: string; name: string; [k: string]: any };

const focus = HTMLElement.prototype.focus;
/** cmdk pulls focus to its own box whenever its list changes while any command box has it. With From and
    To on one card, the second took it from the first as the stations arrived, and typing went there. */
const keepsToItself = (el: HTMLInputElement | null) => {
  if (el) el.focus = (o) => void (document.activeElement !== el && document.activeElement?.hasAttribute("cmdk-input") ? 0 : focus.call(el, o));
};
/** Moves on to another place field. */
export const goToPlace = (id: string) => {
  const el = document.getElementById(id)?.querySelector("input");
  if (el) focus.call(el);
};

/** A station or an airport: type a name, an old name or a code, and pick. source: stations.js or airports.js. */
export function PlaceField({ source, label, value, onChange, id, onPicked, extra }: { source: any; label: string; value: Place | null; onChange: (p: Place | null) => void; id: string; onPicked?: () => void; extra?: React.ReactNode }) {
  const [text, setText] = React.useState(value?.name || "");
  const [open, setOpen] = React.useState(false);
  const [state, setState] = React.useState<"ready" | "wait" | "lost">(source.ready() ? "ready" : "wait");
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => setText(value?.name || ""), [value?.code, value?.name]);
  const load = React.useCallback(() => {
    if (source.ready()) return setState("ready");
    setState("wait");
    source.load().then(() => setState("ready"), () => setState("lost"));
  }, [source]);
  React.useEffect(load, [load]);
  const pick = (p: Place) => (onChange(p), setText(p.name), setOpen(false), onPicked?.());
  const q = value && text === value.name ? "" : text.trim();
  const rows: { station: Place; via?: string }[] = state !== "ready" ? [] : q ? source.search(q) : source.popular().map((station: Place) => ({ station }));
  const leave = () => {
    // Typed in full and walked away: one clear match is taken, anything else waits for a pick
    if (!value && q) {
      const one = source.resolve(q);
      if (one) onChange(one);
    }
    setOpen(false);
  };
  return (
    <Command id={id} label={label} shouldFilter={false} loop className="h-auto overflow-visible rounded-none bg-transparent" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && leave()}>
      <div className="flex items-center gap-2">
        <label className="min-w-0 flex-1 cursor-text px-4 py-2.5">
          <span className="block text-[0.8125rem] text-muted-foreground">{label}</span>
          <Cmdk.Input ref={(el) => (keepsToItself(el), void (input.current = el))} value={text} onValueChange={(t) => (setText(t), setOpen(true), value && onChange(null))} onFocus={(e) => (e.currentTarget.select(), setOpen(true))} onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(false))} placeholder={source.placeholder} autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="done" className="block h-7 w-full min-w-0 truncate bg-transparent text-lg font-semibold tracking-tight outline-none placeholder:font-normal placeholder:text-muted-foreground/80" />
        </label>
        {value && !open ? <Badge variant="info" className="tn mr-4">{value.code}</Badge> : null}
        {open && text ? <button type="button" aria-label={`Clear ${label.toLowerCase()}`} onPointerDown={(e) => e.preventDefault()} onClick={() => (setText(""), onChange(null), input.current?.focus())} className="tap mr-3 grid size-7 shrink-0 place-items-center rounded-full bg-muted-foreground/20"><XIcon className="size-4" /></button> : null}
        {extra}
      </div>
      <CommandList hidden={!open} className="max-h-72 border-t px-1 pb-1">
        {state === "wait" ? <p role="status" className="shimmer p-4 text-sm text-muted-foreground">{source.loadingText}</p> : null}
        {state === "lost" ? <button type="button" onClick={load} className="p-4 text-left text-sm text-muted-foreground">{source.loadFail} <b className="font-semibold text-foreground">Try again</b></button> : null}
        {state === "ready" ? <CommandEmpty className="p-4 text-left text-sm text-muted-foreground">{source.empty(text)}</CommandEmpty> : null}
        {rows.length ? (
          <CommandGroup heading={q ? undefined : source.popularHeading} className="p-1">
            {rows.map(({ station: s, via }) => {
              const sub = source.sub(s, via);
              return (
                <CommandItem key={s.code} value={s.code} onPointerDown={(e) => e.preventDefault()} onSelect={() => pick(s)} className="min-h-12 gap-3 rounded-xl px-3">
                  <span className="min-w-0 flex-1 leading-snug"><b className="block truncate text-base font-semibold">{s.name}</b>{sub ? <span className="block truncate text-[0.8125rem] text-muted-foreground">{sub}</span> : null}</span>
                  <Badge variant="info" className="tn">{s.code}</Badge>
                </CommandItem>
              );
            })}
          </CommandGroup>
        ) : null}
      </CommandList>
    </Command>
  );
}

/** Two places in one card, the way a ticket reads. */
export const PlacePair = ({ children, className }: { children: React.ReactNode; className?: string }) => <div className={cn("divide-y rounded-2xl bg-secondary/70", className)}>{children}</div>;

import * as React from "react";
import { ArrowLeftIcon, CheckIcon, MapPinIcon, TrainFrontIcon } from "lucide-react";
import { clock, clockDay, dateKey, IST } from "~/util.js";
import { tellArrival, tellSeen } from "~/run-end.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Input } from "@/components/ui/input";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Panel, Time, Words } from "@/components/app/bits";

const MIN = 60000;
const hm = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/**
 * The time someone means by "14:05", given the time it was expected: on that day, unless that
 * would put it in the future (then the day before) or more than 12 hours before it was expected
 * (then the day after: a train due 11:50 PM that got in at 12:20 AM).
 */
export function atClock(hhmm: string, near: string, now = Date.now()) {
  let t = Date.parse(`${dateKey(near)}T${hhmm}:00+05:30`);
  if (t < Date.parse(near) - 12 * 3600000) t += 86400000;
  if (t > now + 5 * MIN) t -= 86400000;
  return new Date(t).toISOString().replace(".000Z", "Z");
}

function TimeSet({ value, set, quick, near }: { value: string; set: (iso: string) => void; quick: { label: string; at: string }[]; near: string }) {
  const nudge = (m: number) => (
    <Button type="button" variant="outline" className="tn flex-1 px-0" aria-label={`${m > 0 ? "Later" : "Earlier"} by ${Math.abs(m)} minute${Math.abs(m) > 1 ? "s" : ""}`} onClick={() => set(new Date(Math.min(Date.now(), Date.parse(value) + m * MIN)).toISOString())}>
      {m > 0 ? `+${m}` : `−${-m}`}
    </Button>
  );
  return (
    <div className="flex flex-col gap-2">
      <label className="relative grid h-20 place-items-center rounded-2xl bg-secondary text-4xl font-bold tracking-tight focus-within:ring-[3px] focus-within:ring-ring/50">
        <Time iso={value} />
        <Input type="time" aria-label="Time" value={hm(value)} onChange={(e) => e.target.value && set(atClock(e.target.value, near))} className="absolute inset-0 h-full cursor-pointer opacity-0" />
      </label>
      <ButtonGroup className="w-full">{[-5, -1, 1, 5].map((m) => <React.Fragment key={m}>{nudge(m)}</React.Fragment>)}</ButtonGroup>
      <div className="flex flex-wrap gap-2">
        {quick.map((q) => (
          <Button key={q.label} type="button" size="sm" variant={Math.abs(Date.parse(q.at) - Date.parse(value)) < MIN ? "default" : "secondary"} onClick={() => set(q.at)}>{q.label}</Button>
        ))}
      </div>
    </div>
  );
}

/** The railway stopped reporting before your stop: tell Track how it ended, or where the train is. */
export function Tell({ run, stop, journey, end, onSaved }: { run: any; stop: any; journey: any; end: any; onSaved: (msg: string) => void }) {
  const who = journey.for || null;
  const halts = run.stops.filter((s: any) => s.halts);
  const lastIdx = halts.reduce((acc: number, s: any, i: number) => (s.passed ? i : acc), 0);
  const mineIdx = Math.max(0, halts.findIndex((s: any) => s.code === stop.code));
  const seen = end.lastSeen || {};
  const expected = end.expected || stop.sched.arr;
  const minute = () => new Date(Math.floor(Date.now() / MIN) * MIN).toISOString();
  const exp = Date.parse(expected) <= Date.now() ? expected : minute();
  const ahead = halts.slice(lastIdx + 1, mineIdx);

  const [step, setStep] = React.useState<"ask" | "in" | "on">("ask");
  const [at, setAt] = React.useState(exp);
  const [where, setWhere] = React.useState(stop.code);
  const [pf, setPf] = React.useState("");
  const [passed, setPassed] = React.useState(ahead.at(-1)?.code || "");

  const place = seen.kmLeft > 0 ? `${seen.kmLeft} km before ${stop.name}` : seen.place ? `near ${seen.place}` : null;
  const save = () => {
    if (step === "in") {
      const s = halts.find((x: any) => x.code === where) || stop;
      if (tellArrival(journey, { code: s.code, name: s.name, at, pf: pf ? (/^\d+$/.test(pf) ? Number(pf) : pf) : null })) onSaved(`Saved: ${who ? `${who} got` : "you got"} in at ${s.name}, ${clock(at)}`);
    } else {
      const s = ahead.find((x: any) => x.code === passed);
      if (s && tellSeen(journey, { code: s.code, name: s.name, at })) onSaved(`Saved: passed ${s.name} at ${clock(at)}. Times ahead are worked out from that.`);
    }
  };
  const quickIn = [{ label: `Expected · ${clock(exp)}`, at: exp }];
  const since = Date.now() - Date.parse(exp);
  if (since < 6 * 3600000 && Math.abs(since) > 2 * MIN) quickIn.push({ label: "Just now", at: minute() });

  return (
    <Panel role="region" aria-labelledby="tell-q" className="bg-linear-to-b from-primary/10 to-card">
      <Badge variant="late">Not reported</Badge>
      <h3 id="tell-q" className="text-xl leading-snug font-bold tracking-tight">{who ? `Did ${who} reach ${stop.name}?` : `Did you reach ${stop.name}?`}</h3>
      {step === "ask" ? (
        <>
          <p className="text-[0.9375rem] text-muted-foreground">
            <Words parts={["The railway's last report was ", seen.at ? { b: clockDay(seen.at) } : "a while ago", ...(place ? [", ", { b: place }] : []), `. Nothing since. Tell Track how it went and ${who ? `${who}'s` : "your"} trip, stats and history will use it.`]} />
          </p>
          <Item asChild variant="outline" className="press rounded-2xl bg-card text-left">
            <button type="button" onClick={() => setStep("in")}>
              <ItemMedia variant="icon" className="rounded-xl border-0 bg-success-soft text-success-foreground"><CheckIcon /></ItemMedia>
              <ItemContent><ItemTitle>{who ? `Yes, ${who} got in` : "Yes, I got in"}</ItemTitle><ItemDescription>At {stop.name} or elsewhere</ItemDescription></ItemContent>
            </button>
          </Item>
          {/* Only when there's a station between the last report and yours to say it passed */}
          {ahead.length ? (
            <Item asChild variant="outline" className="press rounded-2xl bg-card text-left">
              <button type="button" onClick={() => (setAt(minute()), setStep("on"))}>
                <ItemMedia variant="icon" className="rounded-xl border-0 bg-train-soft text-train-foreground"><TrainFrontIcon /></ItemMedia>
                <ItemContent><ItemTitle>{who ? `${who} is still on board` : "Still on board"}</ItemTitle><ItemDescription>Tell Track where the train is</ItemDescription></ItemContent>
              </button>
            </Item>
          ) : null}
        </>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), save())}>
          {step === "on" ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">The last station it passed</legend>
              <RadioGroup value={passed} onValueChange={setPassed} className="gap-0 overflow-hidden rounded-2xl border bg-card">
                {ahead.map((s: any) => (
                  <Label key={s.code} className="flex min-h-12 items-center gap-3 border-b px-4 text-[0.9375rem] last:border-0">
                    <RadioGroupItem value={s.code} />
                    <span className="flex-1">{s.name}</span>
                    <Time iso={s.sched.arr || s.sched.dep} className="text-sm text-muted-foreground" />
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
          ) : null}
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold">{step === "in" ? "When did it get in?" : "When?"}</p>
            <TimeSet value={at} set={setAt} near={expected} quick={step === "in" ? quickIn : [{ label: "Just now", at: minute() }]} />
          </div>
          {step === "in" ? (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="tell-where" className="font-semibold"><MapPinIcon className="size-4" />Where?</Label>
                <NativeSelect id="tell-where" value={where} onChange={(e) => setWhere(e.target.value)} className="h-12 rounded-xl bg-card">
                  {halts.slice(Math.max(1, lastIdx)).map((s: any) => <NativeSelectOption key={s.code} value={s.code}>{s.name}</NativeSelectOption>)}
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold">Platform <span className="font-normal text-muted-foreground">optional</span></p>
                <ToggleGroup type="single" variant="outline" spacing={1.5} value={pf} onValueChange={setPf} aria-label="Platform (optional)" className="grid w-full grid-cols-5">
                  {Array.from({ length: 9 }, (_, i) => <ToggleGroupItem key={i} value={String(i + 1)} className="tn h-11 rounded-xl bg-card">{i + 1}</ToggleGroupItem>)}
                  <Input aria-label="Another platform" placeholder="Other" maxLength={3} autoCapitalize="characters" value={/^[1-9]$/.test(pf) ? "" : pf} onChange={(e) => setPf(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ""))} className="h-11 rounded-xl px-1 text-center" />
                </ToggleGroup>
              </div>
            </>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" onClick={() => setStep("ask")}><ArrowLeftIcon />Back</Button>
            <Button type="submit"><CheckIcon />{step === "in" ? "Save arrival" : "Save"}</Button>
          </div>
        </form>
      )}
    </Panel>
  );
}

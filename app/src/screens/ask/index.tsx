import { latest } from "~/trips.js";
import * as React from "react";
import { ArrowUpIcon, ChevronRightIcon, Trash2Icon } from "lucide-react";
import { answer } from "~/ask.js";
import { api, ApiError, planeInfo } from "~/api.js";
import { isPast, sortedJourneys } from "~/journeys.js";
import { arrivalPlace, arrivalWeather } from "~/know.js";
import { get } from "~/live.js";
import { allZones } from "~/zones.js";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Message, MessageAvatar, MessageContent } from "@/components/ui/message";
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport } from "@/components/ui/message-scroller";
import { TrackMark } from "@/components/app/bands";
import { Points } from "@/components/app/insight";
import { todayFor } from "@/components/app/day-field";
import { toast } from "@/components/app/toast";
import { Pushed } from "@/components/app/screen";
import { navigate, today, useRoute } from "@/lib/router";
import { openAdd } from "@/lib/sheets";
import { keep } from "@/lib/store";

type Said = { who: "you" | "bot"; text: string; points?: any[]; action?: { label: string; params?: any; pnr?: string }; chips?: string[] };
const KEY = "ask-log";
const HELLO: Said = {
  who: "bot",
  text: "Hey, I'm Track. Ask me about your trips, or about any train, flight, PNR or plane, the way you'd ask a friend. I'm not an AI: I read your saved trips and the same live data Track shows, with simple rules, right here on your phone.",
  chips: ["When's my next trip?", "What's my seat?", "How much have I travelled?", "Is 6E 6254 usually late?"],
};
const read = (): Said[] => {
  try {
    const l = JSON.parse(keep.get(KEY) || "[]");
    return Array.isArray(l) ? l.filter((m) => m && typeof m.text === "string") : [];
  } catch {
    return [];
  }
};
const deps = (memory: any) => ({
  journeys: sortedJourneys("all"), latest, isPast, now: Date.now(), today: today(), memory,
  zones: (name: string) => (allZones() as string[]).find((z) => z.toLowerCase().split("/").pop() === name.trim().toLowerCase().replace(/\s+/g, "_")) || null,
  flight: (no: string, date?: string) => get("flight", no, date || todayFor("flight")),
  train: (no: string, date?: string) => get("train", no, date || today()),
  pnr: (pnr: string) => api("/api/pnr", { pnr }, { timeout: 45000, retries: 0 }),
  plane: (reg: string) => planeInfo(reg),
  weather: async (j: any) => {
    const at: any = await arrivalPlace(j);
    return at ? arrivalWeather(at.lat, at.lon, j.arr || j.dep).catch(() => null) : null;
  },
});

/** A conversation about your trips, kept on this phone. */
export function Ask() {
  const r = useRoute();
  const [log, setLog] = React.useState(read);
  const [q, setQ] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const it = React.useRef({ memory: {} as any, busy: false, last: 0, talk: 0 }).current;
  // Saved first: an answer that comes after you've gone to another screen is there when you're back
  const add = (m: Said) => {
    const next = [...read(), m].slice(-40);
    keep.set(KEY, JSON.stringify(next));
    setLog(next);
  };
  // One question at a time, short ones, and no faster than one every 1.5 s, so nobody can turn the
  // chat into a way to hammer the live sources
  const ask = async (text: string) => {
    const words = text.trim().slice(0, 300);
    if (!words || it.busy) return;
    it.busy = true;
    setBusy(true);
    setQ("");
    add({ who: "you", text: words });
    const talk = it.talk;
    const wait = Math.max(0, 1500 - (Date.now() - it.last));
    if (wait) await new Promise((ok) => setTimeout(ok, wait));
    it.last = Date.now();
    // (a short pause at least, so the reply reads as a reply, not a flash)
    const [a]: any[] = await Promise.all([
      answer(words, deps(it.memory)).catch((e: any) => ({ text: e instanceof ApiError ? e.message : "Something went wrong looking that up. Try again in a minute." })),
      new Promise((ok) => setTimeout(ok, 450)),
    ]);
    it.busy = false;
    setBusy(false);
    if (talk !== it.talk) return; // cleared while it was working
    if (a.about) it.memory = { about: a.about };
    add({ who: "bot", text: a.text, points: a.points, action: a.action, chips: a.chips });
  };
  React.useEffect(() => {
    if (!r.q) return;
    navigate({ v: "ask" }, { replace: true, instant: true });
    ask(r.q);
  }, [r.q]);
  const clear = () => {
    it.talk++;
    it.memory = {};
    keep.set(KEY, null);
    setLog([]);
    toast("Conversation cleared");
  };
  const list = log.length ? log : [HELLO];
  return (
    <div className="flex h-dvh flex-col">
      <Pushed scene="peaks" fill title="Ask Track" sub="Answered on this phone" actions={log.length ? <Button variant="ghost" size="icon" aria-label="Clear this conversation" onClick={clear}><Trash2Icon className="size-5" /></Button> : null}>
        <MessageScrollerProvider autoScroll defaultScrollPosition="end">
          <MessageScroller>
            <MessageScrollerViewport aria-label="Conversation" className="px-4">
              <MessageScrollerContent aria-live="polite" className="mx-auto w-full max-w-2xl gap-5 py-4">
                {list.map((m, i) => <MessageScrollerItem key={i} messageId={String(i)} scrollAnchor={m.who === "you"}><Turn m={m} ask={ask} last={i === list.length - 1 && !busy} /></MessageScrollerItem>)}
                {busy ? <MessageScrollerItem messageId="wait"><Message><Me /><MessageContent><Bubble variant="secondary"><BubbleContent role="status" aria-label="Working it out" className="shimmer rounded-3xl rounded-bl-lg bg-card! px-4 py-2.5 text-base text-muted-foreground">Looking it up</BubbleContent></Bubble></MessageContent></Message></MessageScrollerItem> : null}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
        <form noValidate onSubmit={(e) => (e.preventDefault(), ask(q))} className="mx-auto w-full max-w-2xl shrink-0 px-4 pt-2 pb-[calc(var(--tabbar)+1.5rem+env(safe-area-inset-bottom))] lg:pb-6">
          <InputGroup className="h-14 rounded-full border-transparent bg-card pl-2 shadow-[0_8px_24px_oklch(0.3_0.04_262/9%)] dark:border-border dark:shadow-none">
            <InputGroupInput value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} aria-label="Ask about a trip, a train, a flight or a PNR" placeholder="Ask about a trip, train or flight" autoComplete="off" enterKeyHint="send" className="h-full text-[1.0625rem]" />
            <InputGroupAddon align="inline-end" className="pr-2!"><InputGroupButton type="submit" size="icon-sm" variant="default" aria-label="Send" disabled={!q.trim() || busy} className="tap size-10 rounded-full"><ArrowUpIcon className="size-5" /></InputGroupButton></InputGroupAddon>
          </InputGroup>
        </form>
      </Pushed>
    </div>
  );
}

const Me = () => <MessageAvatar className="size-9 self-start bg-card"><TrackMark className="size-6" /></MessageAvatar>;

function Turn({ m, ask, last }: { m: Said; ask: (q: string) => void; last: boolean }) {
  if (m.who === "you") return <Message align="end"><MessageContent><Bubble align="end"><BubbleContent className="rounded-3xl rounded-br-lg px-4 py-2.5 text-base">{m.text}</BubbleContent></Bubble></MessageContent></Message>;
  const act = m.action;
  return (
    <Message>
      <Me />
      <MessageContent>
        <Bubble variant="secondary" className="max-w-[92%]">
          <BubbleContent className="flex flex-col gap-3 rounded-3xl rounded-bl-lg bg-card! px-4 py-3 text-base">
            <p className="whitespace-pre-line">{m.text}</p>
            {m.points?.length ? <Points list={m.points} /> : null}
            {act ? <Button size="sm" variant="secondary" className="self-start" onClick={() => (act.pnr ? openAdd(null, { kind: "train", pnr: act.pnr }) : navigate(act.params))}>{act.label}<ChevronRightIcon /></Button> : null}
          </BubbleContent>
        </Bubble>
        {last && m.chips?.length ? <div className="flex flex-wrap gap-2 pt-1">{m.chips.map((c) => <Button key={c} size="sm" variant="outline" className="h-auto min-h-9 max-w-full bg-transparent py-1.5 whitespace-normal" onClick={() => ask(c)}>{c}</Button>)}</div> : null}
      </MessageContent>
    </Message>
  );
}

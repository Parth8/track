import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { addDays, IST, prefersReducedMotion, todayIn } from "~/util.js";
import { EARLIEST, LATEST_DAYS } from "~/dates.js";
import { isReg } from "./omni";

/** The address is the only state: every screen can be opened, shared and gone back to by its link. */
export type Mode = "train" | "flight";
export type Screen = "home" | "journeys" | "plans" | "search" | "profile" | "ask" | "results" | "status" | "plane";
export type Params = Record<string, string | null | undefined>;

export const TABS: Screen[] = ["home", "journeys", "plans", "search", "profile"];
const DEPTH: Record<Screen, number> = { home: 0, journeys: 0, plans: 0, search: 0, profile: 0, ask: 1, results: 1, status: 2, plane: 2 };

export const today = () => todayIn(IST);

/** A day the app can show (a real date, from 1990 to a year ahead), or "". */
export function okDate(d: string | null) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return "";
  const t = Date.parse(`${d}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== d) return ""; // 2026-02-31
  return d! >= EARLIEST && d! <= addDays(today(), LATEST_DAYS) ? d! : "";
}

export function readRoute(loc: { search: string; hash: string } = location) {
  const p = new URLSearchParams(loc.search);
  const m = p.get("m");
  const mode = m === "train" || m === "flight" ? (m as Mode) : null;
  const v = p.get("v");
  const code = (k: string) => ((p.get(k) || "").toUpperCase().match(/^[A-Z]{1,5}$/) || [""])[0];
  const date = okDate(p.get("d"));
  const r = {
    mode,
    no: (p.get("no") || "").toUpperCase(),
    date,
    badDate: !!p.get("d") && !date,
    stop: (p.get("s") || "").toUpperCase(),
    board: /^[A-Za-z]{1,5}$/.test(p.get("b") || "") ? p.get("b")!.toUpperCase() : "",
    by: p.get("by") === "route" ? ("route" as const) : ("number" as const),
    from: code("from"),
    to: code("to"),
    time: /^(([01]\d|2[0-3]):[0-5]\d|now)$/.test(p.get("t") || "") ? p.get("t")! : "",
    reg: m === "flight" && isReg(p.get("reg") || "") ? p.get("reg")!.toUpperCase() : "",
    // Journeys: the list, one of yours (id), or one someone shared (a short id, or all of it after #)
    id: /^[a-z0-9]{4,24}$/i.test(p.get("id") || "") ? p.get("id") : null,
    add: p.get("add") === "1",
    s: !m && v === "journey" && /^[0-9A-Za-z]{7}$/.test(p.get("s") || "") ? p.get("s") : null,
    hash: !m && v === "journey" && /^#?trackj1\./.test(loc.hash) ? loc.hash.slice(1) : null,
    q: p.get("q") || "",
    shared: p.get("shared") === "1",
    screen: "home" as Screen,
  };
  if (!mode) r.screen = v === "profile" || v === "ask" || v === "plans" ? v : v === "journey" ? "plans" : v === "explore" ? "search" : "home";
  else if (r.reg) r.screen = "plane";
  else if (r.no) r.screen = "status";
  else if (v === "journeys") r.screen = "journeys";
  else r.screen = r.from && r.to && r.by !== "route" ? "results" : "search";
  return r;
}
export type Route = ReturnType<typeof readRoute>;

let route = readRoute();
let tab: Screen = TABS.includes(route.screen) ? route.screen : route.screen === "ask" ? "home" : "search";
const subs = new Set<() => void>();
const tell = () => subs.forEach((fn) => fn());
const subscribe = (fn: () => void) => (subs.add(fn), () => void subs.delete(fn));

export const useRoute = () => useSyncExternalStore(subscribe, () => route);
export const useTab = () => useSyncExternalStore(subscribe, () => tab);
export const currentRoute = () => route;
export const onRoute = subscribe;

const scrolls = new Map<string, number>();

/** Fetches a screen's code (app.tsx): it's waited for, a moment, so nobody sees an empty page slide in. */
let ready: (s: Screen) => Promise<unknown> | null = () => null;
export const screensFrom = (fn: typeof ready) => void (ready = fn);

/* The card that was tapped, when it has a [data-morph]: it grows into the next screen's [data-hero],
   and Back shrinks it into its place again. */
let tapped: HTMLElement | null = null;
const cameFrom: string[] = [];
addEventListener("click", (e) => {
  const el = (e.target as Element).closest?.("a, button");
  tapped = (el?.querySelector<HTMLElement>("[data-morph]") ?? el?.closest<HTMLElement>("[data-morph]")) || null;
}, true);
const named = (el: HTMLElement | null | undefined, name: string) => void (el && (el.style.viewTransitionName = name));
const onScreen = (el: HTMLElement | null | undefined) => {
  const b = el?.getBoundingClientRect();
  return !!b && b.bottom > 0 && b.top < innerHeight;
};
let turn = 0;
let settling: ReturnType<typeof setTimeout>;
/** The new screen's cards settle in, once. */
export function settleIn() {
  document.documentElement.dataset.enter = "";
  clearTimeout(settling);
  settling = setTimeout(() => delete document.documentElement.dataset.enter, 900);
}

function go(opts: { pop?: boolean; instant?: boolean; back?: boolean; keepScroll?: boolean } = {}) {
  const from = route;
  const to = readRoute();
  const me = ++turn;
  const apply = () => {
    if (me === turn) route = to;
    if (TABS.includes(to.screen)) tab = to.screen;
    else if (to.screen === "results") tab = "search";
    if (!opts.pop && !opts.instant && from.screen !== to.screen) settleIn();
    flushSync(tell);
    // What had the keyboard is gone with its screen: start at the new one's title, which also says where you are
    if (from.screen !== to.screen && (!document.activeElement || document.activeElement === document.body)) {
      const h1 = document.querySelector<HTMLElement>("h1");
      if (h1) (h1.setAttribute("tabindex", "-1"), (h1.style.outline = "none"), h1.focus({ preventScroll: true }));
    }
    if (!opts.keepScroll) window.scrollTo({ top: opts.pop ? scrolls.get(location.search) || 0 : 0, behavior: "instant" });
  };
  const same = from.screen === to.screen && from.no === to.no;
  if (!document.startViewTransition || prefersReducedMotion() || opts.instant || same || document.hidden) return apply();
  const wait = ready(to.screen);
  if (!wait) return move();
  Promise.race([wait.catch(() => null), new Promise((r) => setTimeout(r, 1200))]).then(() => me === turn && move());

  function move() {
  const deeper = DEPTH[to.screen] - DEPTH[from.screen];
  document.documentElement.dataset.nav = deeper > 0 ? "push" : deeper < 0 || opts.back ? "pop" : TABS.indexOf(to.screen) > TABS.indexOf(from.screen) ? "right" : TABS.indexOf(to.screen) >= 0 && TABS.indexOf(from.screen) >= 0 ? "left" : "fade";
  // What was tapped, or on the way back, the top of the screen being left
  const key = opts.pop ? cameFrom.pop() : (cameFrom.push(tapped?.dataset.morph || ""), tapped?.dataset.morph);
  const hero = () => document.querySelector<HTMLElement>("[data-hero]");
  const card = () => [...document.querySelectorAll<HTMLElement>("[data-morph]")].find((x) => x.dataset.morph === key);
  const old = key ? (opts.pop ? hero() : tapped) : null;
  let fresh: HTMLElement | null | undefined = null;
  tapped = null;
  if (onScreen(old)) (named(old, "hero"), (document.documentElement.dataset.nav = "morph"));
  const t = document.startViewTransition(() => {
    apply();
    if (!onScreen(old) && !old) return;
    named(old, "");
    fresh = opts.pop ? card() : hero();
    onScreen(fresh) ? named(fresh, "hero") : (document.documentElement.dataset.nav = opts.pop ? "pop" : "push");
  });
  t.ready.catch(() => {}); // cancelled by the keyboard opening, say: the page has already changed
  t.finished.catch(() => {}).finally(() => (named(fresh, ""), me === turn && delete document.documentElement.dataset.nav));
  }
}

export const hrefOf = (params: Params) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
  return qs ? `?${qs}` : "/";
};

let ownBack = 0; // a sheet's own Back is on its way
const afterBack: (() => void)[] = []; // what has to wait for it

export function navigate(params: Params, opts: { replace?: boolean; instant?: boolean; back?: boolean; state?: unknown; keepScroll?: boolean } = {}) {
  if (ownBack) return void afterBack.push(() => navigate(params, opts)); // or that Back would undo this
  scrolls.set(location.search, window.scrollY);
  overlays.slice().reverse().forEach((o) => o.close());
  history[opts.replace ? "replaceState" : "pushState"](opts.state ?? null, "", params.keepUrl ? location.href : hrefOf(params));
  go(opts);
}

/** Back, where this visit has somewhere to go back to; otherwise to `fallback`. */
export function goBack(fallback: Params = {}) {
  if (history.state?.inside || depth > 0) history.back();
  else navigate(fallback, { back: true });
}
let depth = 0;
const push = history.pushState.bind(history);
history.pushState = (s, t, u) => (depth++, push({ ...(s || {}), inside: true }, t, u));

/* ---- Back closes a sheet, the way it does in every phone app ----
   Each sheet adds a history entry as it opens. Closed any other way (a swipe, Escape, a button) it
   takes that entry back off, but only while it's still the current one. */
type Overlay = { id: string; close: () => void };
const overlays: Overlay[] = [];
let orphan: string | null = null; // just closed; the next sheet to open in the same breath takes its place

export function openOverlay(close: () => void) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const me = { id, close };
  let shut = false;
  const put = () => {
    if (shut) return;
    const state = { ...(history.state || {}), sheet: id };
    if (orphan && history.state?.sheet === orphan) history.replaceState(state, "");
    else history.pushState(state, "", location.href);
    orphan = null;
    overlays.push(me);
  };
  ownBack ? afterBack.push(put) : put(); // the last sheet's Back would take this one's entry
  return () => {
    shut = true;
    const at = overlays.indexOf(me);
    if (at < 0) return; // closed by Back
    overlays.splice(at, 1);
    if (history.state?.sheet !== id) return; // another screen has opened since
    orphan = id;
    setTimeout(() => {
      if (orphan !== id) return;
      orphan = null;
      if (history.state?.sheet !== id) return;
      ownBack++;
      history.back();
    });
  };
}

window.addEventListener("popstate", () => {
  depth = Math.max(0, depth - 1);
  if (ownBack) {
    ownBack--;
    if (!ownBack) afterBack.splice(0).forEach((run) => run());
    return;
  }
  const top = overlays.pop();
  if (top) return top.close();
  if (history.state?.sheet) return history.back(); // left by a sheet that opened another screen: step over it
  go({ pop: true });
});

/** For a link that should also open in a new tab: a real href, and a plain click stays inside. */
export const linkTo = (params: Params, opts?: Parameters<typeof navigate>[1]) => ({
  href: hrefOf(params),
  onClick: (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    navigate(params, opts);
  },
});

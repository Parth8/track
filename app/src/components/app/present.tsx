import * as React from "react";
import { XIcon } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { openOverlay } from "@/lib/router";
import { useWide } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * Sheets from anywhere: present({ title, body }) puts one up and returns how to close it.
 * On a phone it's a drawer you swipe away; on anything wider, a dialog. Back closes either.
 */
type Spec = {
  title: React.ReactNode;
  /** Read out, not shown, when the title alone doesn't say what the sheet is */
  about?: string;
  body: React.ReactNode | ((close: () => void, change: (patch: Partial<Spec>) => void) => React.ReactNode);
  /** Buttons that stay at the foot while the rest scrolls */
  foot?: React.ReactNode;
  wide?: boolean;
  bare?: boolean;
  /** Fills the screen, whatever its size: the wallet, a replay, the year */
  full?: "dark" | "theme";
  /** Asked before a swipe or a tap outside throws away what you typed */
  dirty?: () => boolean;
  onClose?: () => void;
};
type Item = Spec & { id: number; open: boolean; from: HTMLElement | null };

let items: Item[] = [];
let next = 1;
const subs = new Set<() => void>();
const set = (list: Item[]) => {
  items = list;
  // What moves on the page behind an open sheet rests until it closes
  const [root, open] = [document.documentElement, list.some((x) => x.open)];
  if (open !== root.hasAttribute("data-resting")) (root.toggleAttribute("data-resting", open), document.dispatchEvent(new Event("covered")));
  subs.forEach((fn) => fn());
};

export function present(spec: Spec) {
  const id = next++;
  const at = document.activeElement as HTMLElement | null; // where the keyboard was: it goes back there after
  set([...items, { ...spec, id, open: true, from: items.find((x) => x.open)?.from ?? at }]);
  const close = () => dismiss(id);
  return close;
}
function dismiss(id: number) {
  const it = items.find((x) => x.id === id);
  if (!it?.open) return;
  set(items.map((x) => (x.id === id ? { ...x, open: false } : x)));
  it.onClose?.();
  setTimeout(() => set(items.filter((x) => x.id !== id)), 500); // after it has slid away
}

type Ask = { title: string; body?: string; action: string; danger?: boolean; done: (yes: boolean) => void };
let asking: Ask | null = null;
/** "Delete all trips?": resolves true only on the action. */
export const ask = (a: Omit<Ask, "done">) =>
  new Promise<boolean>((done) => {
    asking = { ...a, done };
    subs.forEach((fn) => fn());
  });

export function Presenter() {
  const list = React.useSyncExternalStore((fn) => (subs.add(fn), () => void subs.delete(fn)), () => items);
  const q = React.useSyncExternalStore((fn) => (subs.add(fn), () => void subs.delete(fn)), () => asking);
  const last = React.useRef<Ask | null>(null);
  if (q) last.current = q;
  const answer = React.useCallback((yes: boolean) => {
    const was = asking;
    asking = null;
    subs.forEach((fn) => fn());
    was?.done(yes);
  }, []);
  React.useEffect(() => (q ? openOverlay(() => answer(false)) : undefined), [q, answer]); // Back says no
  return (
    <>
      {list.map((it) => (
        <Sheet key={it.id} it={it} />
      ))}
      <AlertDialog open={!!q} onOpenChange={(o) => !o && asking && answer(false)}>
        <AlertDialogContent className="max-w-[calc(100%-2.5rem)] rounded-3xl sm:max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{last.current?.title}</AlertDialogTitle>
            <AlertDialogDescription className={last.current?.body ? "" : "sr-only"}>{last.current?.body || last.current?.title}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="grid grid-cols-2 gap-2 sm:flex-none">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant={last.current?.danger ? "destructive" : "default"} onClick={() => answer(true)}>
              {last.current?.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** If something in a sheet breaks, or its file can't be fetched, only the sheet says so: the app behind it stands. */
class Safe extends React.Component<{ close: () => void; children: React.ReactNode }, { broke: boolean }> {
  state = { broke: false };
  static getDerivedStateFromError = () => ({ broke: true });
  render() {
    if (!this.state.broke) return this.props.children;
    return (
      <div role="alert" className="m-auto flex max-w-sm flex-col items-center gap-4 p-8 text-center">
        <p className="text-lg font-semibold text-balance">{navigator.onLine === false ? "This needs a connection the first time." : "This couldn't open just now."}</p>
        <p className="text-muted-foreground">Your trips are safe on this phone.</p>
        <Button size="lg" onClick={this.props.close}>Close</Button>
      </div>
    );
  }
}

function Sheet({ it }: { it: Item }) {
  const onCloseAutoFocus = (e: Event) => {
    e.preventDefault();
    // Back to what opened it; over another sheet, to that one
    const under = items.some((x) => x.open) && [...document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]')].at(-1);
    if (under) return void (under.contains(document.activeElement) || (under.querySelector<HTMLElement>("[data-title]") || under).focus({ preventScroll: true }));
    if (it.from?.isConnected) it.from.focus({ preventScroll: true });
  };
  // The keyboard and the screen reader come along: to the title, unless a field in it has taken them already
  const top = React.useRef<HTMLHeadingElement>(null);
  const onOpenAutoFocus = (e: Event) => {
    e.preventDefault();
    if (!(e.target as HTMLElement)?.contains?.(document.activeElement)) top.current?.focus({ preventScroll: true });
  };
  const [wide] = React.useState(useWide()); // as it opened: turning the phone would start the form in it again
  const close = React.useCallback(() => dismiss(it.id), [it.id]);
  const [stays, stay] = React.useReducer((n: number) => n + 1, 0);
  const latest = React.useRef(() => {});
  // Back asks too, before what you typed is lost; and if you stay, Back can close it again
  React.useEffect(() => (it.open ? openOverlay(() => latest.current()) : undefined), [it.open, stays]);
  // A screen of its own hides the page: everything moving under it rests until it closes
  React.useEffect(() => {
    if (!it.full || !it.open) return;
    const root = document.documentElement;
    const say = () => document.dispatchEvent(new Event("covered"));
    const t = setTimeout(() => ((root.dataset.covered = ""), say()), 350); // once it has faded in
    return () => {
      clearTimeout(t);
      delete root.dataset.covered;
      say();
    };
  }, [it.full, it.open]);
  const leave = async (o: boolean) => {
    if (o) return;
    if (it.dirty?.() && !(await ask({ title: "Close without saving?", body: "What you typed here will be lost.", action: "Close" }))) return stay();
    close();
  };
  latest.current = () => void leave(false);
  const change = React.useCallback((patch: Partial<Spec>) => set(items.map((x) => (x.id === it.id ? { ...x, ...patch } : x))), [it.id]);
  const body = <Safe close={close}>{typeof it.body === "function" ? it.body(close, change) : it.body}</Safe>;
  const foot = it.foot ? <div className="border-t bg-background/80 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-xl">{it.foot}</div> : null;
  const about = it.about || "";
  if (it.full)
    return (
      <Dialog open={it.open} onOpenChange={leave}>
        <DialogContent onCloseAutoFocus={onCloseAutoFocus} showCloseButton={false} data-full {...(it.full === "dark" ? { "data-theme": "dark" } : {})} aria-describedby={undefined} className="inset-0 flex size-full max-w-none translate-0 flex-col gap-0 rounded-none border-0 bg-background p-0 text-foreground sm:max-w-none">
          <DialogTitle className="sr-only">{it.title}</DialogTitle>
          {body}
        </DialogContent>
      </Dialog>
    );
  if (wide)
    return (
      <Dialog open={it.open} onOpenChange={leave}>
        <DialogContent onCloseAutoFocus={onCloseAutoFocus} showCloseButton={false} className={cn("flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-3xl p-0", it.wide ? "sm:max-w-2xl" : "sm:max-w-lg")} {...(about ? {} : { "aria-describedby": undefined })}>
          <div className={cn("flex items-center justify-between gap-3 px-6 pt-5 pb-3", it.bare && "sr-only")}>
            <DialogTitle className="text-xl font-semibold tracking-tight">{it.title}</DialogTitle>
            <Button variant="secondary" size="icon-sm" className="rounded-full" aria-label="Close" onClick={() => leave(false)}>
              <XIcon />
            </Button>
          </div>
          {about ? <DialogDescription className="sr-only">{about}</DialogDescription> : null}
          <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", it.bare ? "" : "px-6 pb-6")}>{body}</div>
          {foot}
        </DialogContent>
      </Dialog>
    );
  return (
    <Drawer open={it.open} onOpenChange={leave} repositionInputs={false}>
      <DrawerContent onOpenAutoFocus={onOpenAutoFocus} onCloseAutoFocus={onCloseAutoFocus} className="max-h-[92dvh]! rounded-t-[1.75rem]! border-0!" {...(about ? {} : { "aria-describedby": undefined })}>
        <DrawerTitle ref={top} tabIndex={-1} data-title className={cn("outline-none px-6 pt-3 pb-3 text-left text-2xl font-bold tracking-tight", it.bare && "sr-only")}>{it.title}</DrawerTitle>
        {/* No cross on a phone: you swipe. A screen reader, a switch or a keyboard finds this one */}
        <button type="button" className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:right-4 focus:z-10 focus:rounded-full focus:bg-secondary focus:px-4 focus:py-2 focus:font-semibold" onClick={() => leave(false)}>Close</button>
        {about ? <DrawerDescription className="sr-only">{about}</DrawerDescription> : null}
        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", it.bare ? "" : "px-5", !it.foot && "pb-[max(1.5rem,env(safe-area-inset-bottom))]")}>{body}</div>
        {foot}
      </DrawerContent>
    </Drawer>
  );
}

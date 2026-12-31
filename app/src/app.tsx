import * as React from "react";
import { idle } from "@/lib/keeper";
import { InfoIcon } from "lucide-react";
import { MotionConfig } from "motion/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { Presenter } from "@/components/app/present";
import { Island } from "@/components/app/island";
import { Page } from "@/components/app/screen";
import { toast } from "@/components/app/toast";
import { TabBar } from "@/components/app/tabbar";
import { Trouble } from "@/components/app/trouble";
import { type Route, screensFrom, settleIn, useRoute } from "@/lib/router";
import { Today } from "@/screens/today";

/** Every screen but Today is its own file: all fetched soon after the start, each kept. */
const FILES = {
  status: () => import("@/screens/status"), search: () => import("@/screens/search/form"), results: () => import("@/screens/search/results"), plane: () => import("@/screens/search/plane"),
  profile: () => import("@/screens/you"), ask: () => import("@/screens/ask"), plans: () => import("@/screens/plans"), journeys: () => import("@/screens/trips"),
};
const got = new Map<string, Promise<any>>();
const here = new Map<string, any>();
// In the seconds after a release some of Cloudflare's machines don't have the newest files yet: ask twice more
const fetched = (k: keyof typeof FILES, left = 2): Promise<any> => FILES[k]().catch((e) => (left && navigator.onLine ? new Promise((go) => setTimeout(go, 1500)).then(() => fetched(k, left - 1)) : Promise.reject(e)));
// One that didn't come stays failed for a while: asked again at each drawing, it would ask for ever
const file = (k: keyof typeof FILES) => {
  if (!got.has(k)) got.set(k, fetched(k).then((m) => (here.set(k, m), m), (e) => (setTimeout(() => got.delete(k), 5000), Promise.reject(e))));
  return got.get(k)!;
};
screensFrom((s) => (s === "home" || here.has(s) ? null : file(s as keyof typeof FILES)));
/** Drawn at once when its code is here. (React.lazy would blank the page once even then.) */
const lazy = (k: keyof typeof FILES, name: string) => () => React.createElement((here.get(k) ?? React.use(file(k)))[name]);
const Status = lazy("status", "Status");
const Search = lazy("search", "Search");
const Results = lazy("results", "Results");
const Plane = lazy("plane", "Plane");
const You = lazy("profile", "You");
const Ask = lazy("ask", "Ask");
const Plans = lazy("plans", "Plans");
const Trips = lazy("journeys", "Trips");

function Screen({ r }: { r: Route }) {
  switch (r.screen) {
    case "status": return <Status key={`${r.mode}|${r.no}|${r.date}`} />;
    case "journeys": return <Trips />;
    case "search": return <Search />;
    case "results": return <Results key={`${r.mode}|${r.from}|${r.to}|${r.date}`} />;
    case "plane": return <Plane key={r.reg} />;
    case "profile": return <You />;
    case "ask": return <Ask />;
    case "plans": return <Plans />;
    default: return <Today />;
  }
}

const WORLD: Partial<Record<Route["screen"], string>> = { home: "hills", journeys: "coast", plans: "road", search: "city", profile: "peaks", ask: "peaks" };

/** What the app can do without for now is left out if it breaks. */
class Quiet extends React.Component<{ children: React.ReactNode }, { broke: boolean }> {
  state = { broke: false };
  static getDerivedStateFromError = () => ({ broke: true });
  render() {
    return this.state.broke ? null : this.props.children;
  }
}

/** If a screen breaks, only that screen: it says so, and the tabs still work. */
class Guard extends React.Component<{ at: Route; children: React.ReactNode }, { broke: Route | null }> {
  state = { broke: null as Route | null };
  static getDerivedStateFromError() {
    return { broke: {} as Route };
  }
  componentDidCatch() {
    // A Track left open while newer ones went live: its older files may be gone. Start again on the new one, once
    const at = Number(sessionStorage.getItem("reloaded-at") || 0);
    if (Date.now() - at < 60000 || !navigator.onLine || !idle()) return;
    sessionStorage.setItem("reloaded-at", String(Date.now()));
    location.reload();
  }
  componentDidUpdate(was: { at: Route }) {
    if (this.state.broke && was.at !== this.props.at) this.setState({ broke: null });
  }
  render() {
    if (!this.state.broke) return this.props.children;
    return <Page title=""><Trouble Icon={InfoIcon} title="This screen couldn't open" body="Your trips are safe on this phone. Reload Track to try it again." acts={[{ label: "Reload Track", run: () => location.reload() }]} /></Page>;
  }
}

if (!matchMedia("(prefers-reduced-motion: reduce)").matches) settleIn(); // the first screen too

export function App() {
  const r = useRoute();
  React.useEffect(() => {
    const t = setTimeout(() => (Object.keys(FILES) as (keyof typeof FILES)[]).forEach((k) => void file(k).catch(() => {})), 900);
    return () => clearTimeout(t);
  }, []);
  React.useEffect(() => {
    const name = ({ home: "Track a train or flight", journeys: "Trips · Track", search: "Search · Track", profile: "You · Track", ask: "Ask Track" } as Record<string, string>)[r.screen];
    if (name) document.title = name;
  }, [r.screen]);
  // The world the screen is in colours what's around it: the tab bar, sheets, small icons
  React.useLayoutEffect(() => void (document.documentElement.dataset.world = WORLD[r.screen] || (r.mode === "train" && r.screen !== "search" ? "coast" : r.screen === "search" ? "city" : "hills")), [r.screen, r.mode]);
  React.useEffect(() => void (r.badDate && toast("That link's date didn't look right, so this is today.")), [r.badDate, r.no]);
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <div className="lg:pl-24"><Guard at={r}><React.Suspense fallback={<Page title="">{null}</Page>}><Screen r={r} /></React.Suspense></Guard></div>
        <Quiet><Island /></Quiet>
        <TabBar />
        <Presenter />
        <Toaster position="bottom-center" offset="calc(var(--tabbar) + 1.25rem + env(safe-area-inset-bottom))" mobileOffset={{ bottom: "calc(var(--tabbar) + 1.25rem + env(safe-area-inset-bottom))" }} />
      </TooltipProvider>
    </MotionConfig>
  );
}

import { createRoot } from "react-dom/client";
import { isParcel } from "~/move.js";
import "./index.css";
import { App } from "./app";
import { idle, start } from "./lib/keeper";
import { splash } from "./lib/splash";

createRoot(document.getElementById("root")!).render(<App />);
splash();
start();

// Pinching a page that already fits only knocks it sideways
for (const t of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });

// Trips carried over from Track's old address, after the # (which a browser never sends anywhere)
const arrive = () => {
  const text = location.hash.slice(1);
  if (!isParcel(text)) return;
  history.replaceState(history.state, "", location.pathname + location.search); // out of the bar first
  import("./lib/parcel").then((m) => m.takeParcel(text, { check: true }));
};
arrive();
addEventListener("hashchange", arrive);

// A newer Track went live while this one was open, and the screen just asked for is no longer there: start again on the new one
addEventListener("vite:preloadError", (e) => {
  const at = Number(sessionStorage.getItem("reloaded-at") || 0);
  if (Date.now() - at < 60000 || !navigator.onLine || !idle()) return; // never over something half typed: the screen says it couldn't open
  e.preventDefault();
  sessionStorage.setItem("reloaded-at", String(Date.now()));
  location.reload();
});

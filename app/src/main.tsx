import { createRoot } from "react-dom/client";
import { isParcel } from "~/move.js";
import "./index.css";
import { App } from "./app";
import { start } from "./lib/keeper";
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

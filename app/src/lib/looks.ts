import { keep, looks } from "./store";

const root = document.documentElement.dataset;
const dark = matchMedia("(prefers-color-scheme: dark)");
export type Theme = "light" | "dark" | "auto";

/** The strip around the page (the status bar, the browser's own bar) in the page's own colour. */
/** The phone's own bar in the page's colour. */
export const strip = () => document.querySelector('meta[name="theme-color"]')?.setAttribute("content", root.theme === "dark" ? "#04060d" : "#f2f5f8");

function apply() {
  root.theme = root.themeChoice === "dark" || (root.themeChoice === "auto" && dark.matches) ? "dark" : "light";
  strip();
  looks.bump();
}
dark.addEventListener("change", () => root.themeChoice === "auto" && apply());

export const theme = () => (root.themeChoice || "auto") as Theme;
export function setTheme(t: Theme) {
  root.themeChoice = t;
  keep.set("theme", t);
  apply();
}
export const twelve = () => (root.clock === "24" ? "24" : "12");
export function setClock(c: "12" | "24") {
  root.clock = c;
  keep.set("clock", c);
  looks.bump();
}

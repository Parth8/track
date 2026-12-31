import { tint } from "./bar";
import { keep, looks } from "./store";

const root = document.documentElement.dataset;
const dark = matchMedia("(prefers-color-scheme: dark)");
export type Theme = "light" | "dark" | "auto";

function apply() {
  root.theme = root.themeChoice === "dark" || (root.themeChoice === "auto" && dark.matches) ? "dark" : "light";
  tint();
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

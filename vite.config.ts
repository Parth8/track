import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { splash } from "./js/mark.js";

/** Kept for no signal only once they've been asked for (keeper.ts asks for the map of rivers when there's a trip): letters few names here use, and what's outside the window. */
const later = (f: string) => /^assets\/(window-.*\.json|.*-(cyrillic|cyrillic-ext|greek|greek-ext|vietnamese)-.*\.woff2)$/.test(f);
const js = (f: string) => readFileSync(path.resolve(import.meta.dirname, "js", f), "utf8");

/** The startup screen's drawing and the version, into the page. */
const filled = (): Plugin => ({ name: "track-fill", transformIndexHtml: { order: "pre", handler: (html) => html.replace("%SPLASH%", splash()).replace("%VERSION%", /VERSION = "([^"]+)"/.exec(js("version.js"))![1]) } });

/**
 * Three modules also keep a fixed address: a running Track asks js/version.js whether there's a newer
 * one, and 404.html opens share links with js/links.js and js/move.js. And offline.json lists every
 * file the build named, for the service worker to keep; files.json lists everything on the site, so it
 * knows what to drop.
 */
const fixed = (): Plugin => ({
  name: "track-fixed-files",
  // The startup screen is in the page itself, so it doesn't wait for the app's styles
  transformIndexHtml: { order: "post", handler: (html) => {
    const link = /\s*<link rel="stylesheet"[^>]*>/.exec(html)?.[0];
    return link ? html.replace(link, "").replace('<div id="root">', `${link.trim()}\n  <div id="root">`) : html;
  } },
  generateBundle(_, bundle) {
    for (const f of ["version.js", "links.js", "move.js"]) this.emitFile({ type: "asset", fileName: `js/${f}`, source: js(f) });
    this.emitFile({ type: "asset", fileName: "offline.json", source: JSON.stringify(Object.keys(bundle).filter((f) => f.startsWith("assets/") && !f.endsWith(".map") && !later(f)).map((f) => `/${f}`).concat("/earth/day.webp", "/earth/night.webp")) });
  },
  writeBundle({ dir }) {
    const all = (readdirSync(dir!, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => `/${path.relative(dir!, path.join(f.parentPath, f.name))}`);
    writeFileSync(path.join(dir!, "files.json"), JSON.stringify(all.filter((f) => !f.startsWith("/assets/") || later(f.slice(1)))));
  },
});

// The app is in app/, the data modules it runs on in js/. The built site goes to dist/, which is
// what Cloudflare serves (wrangler.jsonc). The repository's own index.html is not the app: it's the
// page at the old GitHub address, which hands a phone's trips over to trackapp.dev.
export default defineConfig({
  root: "app",
  base: "/",
  plugins: [react(), tailwindcss(), filled(), fixed()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "app/src"), "~": path.resolve(import.meta.dirname, "js") } },
  build: { assetsInlineLimit: 0, outDir: "../dist", emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 700,
    // What rarely changes in a file of its own: a new version of Track doesn't fetch it again
    rollupOptions: { output: { codeSplitting: { groups: [{ name: "vendor", test: /node_modules[\\/](react|react-dom|scheduler|motion|motion-dom|motion-utils|framer-motion|radix-ui|@radix-ui|@floating-ui|sonner|vaul|lucide-react|clsx|tailwind-merge|class-variance-authority)[\\/]/ }] } } } },
  server: { fs: { allow: [".."] } },
});

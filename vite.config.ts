import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const js = (f: string) => readFileSync(path.resolve(import.meta.dirname, "js", f), "utf8");

/**
 * Three modules also keep a fixed address: a running Track asks js/version.js whether there's a newer
 * one, and 404.html opens share links with js/links.js and js/move.js. And offline.json lists every
 * file the build named, for the service worker to keep; files.json lists everything on the site, so it
 * knows what to drop.
 */
const fixed = (): Plugin => ({
  name: "track-fixed-files",
  apply: "build",
  transformIndexHtml: (html) => html.replace("%VERSION%", /VERSION = "([^"]+)"/.exec(js("version.js"))![1]),
  generateBundle(_, bundle) {
    for (const f of ["version.js", "links.js", "move.js"]) this.emitFile({ type: "asset", fileName: `js/${f}`, source: js(f) });
    this.emitFile({ type: "asset", fileName: "offline.json", source: JSON.stringify(Object.keys(bundle).filter((f) => f.startsWith("assets/") && !f.endsWith(".map")).map((f) => `/${f}`).concat("/earth/day.webp", "/earth/night.webp")) });
  },
  writeBundle({ dir }) {
    const all = (readdirSync(dir!, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => `/${path.relative(dir!, path.join(f.parentPath, f.name))}`);
    writeFileSync(path.join(dir!, "files.json"), JSON.stringify(all.filter((f) => !f.startsWith("/assets/"))));
  },
});

/**
 * The 3D globe's own files (CesiumJS, Apache 2.0): the earth and star pictures, and the one worker it
 * runs here. Served from /cesium/ and fetched only when someone opens the globe.
 */
const cesium = (): Plugin => {
  const from = path.resolve(import.meta.dirname, "node_modules/@cesium/engine/Build");
  const files = new Set(["Textures/SkyBox", "IAU2006_XYS"].flatMap((d) => (readdirSync(path.join(from, "Assets", d), { recursive: true }) as string[]).filter((f) => /\.\w+$/.test(f)).map((f) => `Assets/${d}/${f}`)));
  files.add("Assets/Images/ion-credit.png");
  const add = (w: string) => {
    if (files.has(`Workers/${w}`)) return;
    files.add(`Workers/${w}`);
    for (const [, dep] of readFileSync(path.join(from, "Workers", w), "utf8").matchAll(/(?:from\s*|import\s*)"\.\/([^"]+)"/g)) add(dep);
  };
  for (const w of ["createVerticesFromHeightmap.js", "incrementallyBuildTerrainPicker.js", "transferTypedArrayTest.js"]) if (existsSync(path.join(from, "Workers", w))) add(w);
  return {
    name: "track-cesium",
    enforce: "pre",
    // Its readers for 3D models: never used here, and they'd compile code the page's security policy refuses
    resolveId: (id) => (/^(meshoptimizer|@spz-loader\/core|@cesium\/wasm-splats|draco3d|ktx-parse|@zip\.js\/)/.test(id) ? "\0none" : null),
    load: (id) => (id === "\0none" ? `export const ${"BlobReader BlobWriter Data64URIWriter MeshoptDecoder TextReader TextWriter ZipReader ZipWriter configure loadSpz read".split(" ").map((n) => `${n} = null`).join(", ")};` : null),
    configureServer: (s) => void s.middlewares.use("/cesium", (req, res, next) => {
      const f = decodeURIComponent(req.url!.split("?")[0].slice(1));
      if (!files.has(f)) return next();
      if (f.endsWith(".js")) res.setHeader("Content-Type", "text/javascript");
      res.end(readFileSync(path.join(from, f)));
    }),
    generateBundle() {
      for (const f of files) this.emitFile({ type: "asset", fileName: `cesium/${f}`, source: readFileSync(path.join(from, f)) });
      this.emitFile({ type: "asset", fileName: "cesium/Assets/approximateTerrainHeights.json", source: "{}" }); // asked for at the start, and only used by shapes laid on hills
    },
  };
};

// The app is in app/, the data modules it runs on in js/. The built site goes to dist/, which is
// what Cloudflare serves (wrangler.jsonc). The repository's own index.html is not the app: it's the
// page at the old GitHub address, which hands a phone's trips over to trackapp.dev.
export default defineConfig({
  root: "app",
  base: "/",
  plugins: [react(), tailwindcss(), fixed(), cesium()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "app/src"), "~": path.resolve(import.meta.dirname, "js") } },
  build: { assetsInlineLimit: 0, outDir: "../dist", emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 700 },
  server: { fs: { allow: [".."] } },
});

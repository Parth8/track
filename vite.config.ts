import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The app is in app/, the data modules it runs on in js/. The built site goes to dist/, which is
// what Cloudflare serves (wrangler.jsonc). The repository's own index.html is not the app: it's the
// page at the old GitHub address, which hands a phone's trips over to trackapp.dev.
export default defineConfig({
  root: "app",
  base: "/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "app/src"), "~": path.resolve(import.meta.dirname, "js") } },
  build: { assetsInlineLimit: 0, outDir: "../dist", emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 700 },
  server: { fs: { allow: [".."] } },
});

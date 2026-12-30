import { test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../site/worker.js";

// Like Cloudflare: /404.html redirects to /404 with an empty body; /404 serves the page
const env = {
  ASSETS: {
    fetch: async (u) => {
      const path = new URL(u.url || u).pathname;
      if (path === "/404.html") return new Response(null, { status: 307, headers: { Location: "/404" } });
      return new Response("<html>opener</html>", { status: 404 });
    },
  },
};
const req = (path, ua) => new Request(`https://trackapp.dev${path}`, { headers: { "User-Agent": ua } });
const PERSON = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1";
const WHATSAPP = "WhatsApp/2.24.1 A";

test("people opening a share link get the opener page with a 200, not a 404", async () => {
  const res = await handle(req("/t/20703-11Dec-YPR", PERSON), env, async () => assert.fail("no API call for people"));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "<html>opener</html>");
});

test("a chat app's preview of a trip comes from the API's live preview page", async () => {
  let asked = null;
  const fetcher = async (u) => ((asked = u), new Response("<title>Train 20703 · 18 min late</title>", { status: 200 }));
  const res = await handle(req("/t/20703-11Dec-SBC-YPR", WHATSAPP), env, fetcher);
  assert.equal(res.status, 200);
  assert.match(asked, /\/s\/t\/20703\/\d{4}-12-11\/YPR$/);
  assert.match(await res.text(), /18 min late/);
});

test("if the API can't answer, the preview still names the trip", async () => {
  const res = await handle(req("/f/6E6254-14Dec", WHATSAPP), env, async () => new Response("", { status: 502 }));
  assert.match(await res.text(), /og:title" content="Flight 6E 6254"/);
});

test("a journey link previews its name and legs; nothing private is asked for", async () => {
  const data = { name: "Goa weekend", legs: [{ from: { name: "Delhi" }, to: { name: "Goa" } }, { from: { name: "Goa" }, to: { name: "Anjuna" } }] };
  let asked = null;
  const res = await handle(req("/j/Ab3xY9Z", WHATSAPP), env, async (u, o) => ((asked = { u, o }), new Response(JSON.stringify({ kind: "journey", data }), { status: 200 })));
  const html = await res.text();
  assert.match(html, /og:title" content="Goa weekend"/);
  assert.match(html, /Delhi to Anjuna, 2 legs/);
  assert.equal(asked.o.headers.Origin, "https://trackapp.dev");
});

test("a file that isn't there is a 404 nobody keeps, and a person still gets the page that opens Track", async () => {
  const ask = (path, accept) => handle(new Request(`https://trackapp.dev${path}`, { headers: { Accept: accept, "User-Agent": "Mozilla/5.0" } }), env);
  const file = await ask("/assets/you-gone.js", "*/*");
  assert.deepEqual([file.status, file.headers.get("Cache-Control"), await file.text()], [404, "no-store", "Not found"]);
  const page = await ask("/anything", "text/html,*/*");
  assert.deepEqual([page.status, page.headers.get("Cache-Control"), await page.text()], [404, "no-store", "<html>opener</html>"]);
});

// The site at trackapp.dev. Cloudflare serves the files in this folder as they are; this script
// runs first for share links, and last for what isn't there (see wrangler.jsonc), so that:
//   - link previews (WhatsApp, iMessage, Slack) get a page with the trip's own title and live
//     status, from the API's /s/ route, or a journey's name for /j/ links;
//   - people get 404.html's redirect into the app, with a 200 status (it used to answer 404,
//     which some apps treat as a dead link).

import { readTripPath } from "../js/links.js";

const API = "https://journey-api.8parthaggarwal1999.workers.dev";
const SITE = "https://trackapp.dev";
const BOTS = /facebookexternalhit|facebot|twitterbot|whatsapp|telegrambot|slackbot|slack-imgproxy|discordbot|linkedinbot|skypeuripreview|pinterest|redditbot|applebot|iframely|embedly|google-pagerenderer|googlebot|bingbot|duckduckbot|yandex|vkshare|mastodon|bluesky|cardyb|snapchat|line\/|kakaotalk|viber|bot\b|crawler|spider|preview/i;
export const isPreviewBot = (ua) => !/Mozilla\//.test(ua || "") || BOTS.test(ua || "");

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// The same security headers as every file on the site (_headers), for what this script answers itself
const PATIENCE = 4000; // a chat app won't wait long for a preview: after this, the plain words
const SECURE = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'", "Strict-Transport-Security": "max-age=31536000; includeSubDomains" };

/** The opener page (404.html), answered as a page that exists. */
async function opener(request, env) {
  // "/404" (Cloudflare redirects "/404.html" to it, with an empty body); follow one redirect anyway
  let res = await env.ASSETS.fetch(new URL("/404", request.url));
  if (res.status >= 300 && res.status < 400 && res.headers.get("Location")) res = await env.ASSETS.fetch(new URL(res.headers.get("Location"), request.url));
  const headers = new Headers(res.headers); // keeps its encoding and length as served
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "public, max-age=300");
  for (const [k, v] of Object.entries(SECURE)) headers.set(k, v);
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(res.body, { status: 200, headers });
}

/** A small preview page: title, words, picture, and a way through for anyone who lands on it. */
function previewPage({ title, line, image, to }) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Track</title><meta name="description" content="${esc(line)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Track">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(line)}">
<meta property="og:url" content="${esc(to)}"><meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(line)}"><meta name="twitter:image" content="${esc(image)}">
</head><body><a href="${esc(to)}">${esc(title)}</a></body></html>`;
  return new Response(html, { status: 200, headers: { ...SECURE, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60", Vary: "User-Agent" } });
}

/**
 * No such file. Never to be kept: just after a release some of Cloudflare's machines don't have the
 * newest files yet, and with the year that /assets/ files are kept for, one early 404 would stay on
 * that phone, whatever it reloaded.
 */
async function missing(request, env) {
  const headers = { ...SECURE, "Cache-Control": "no-store", "Content-Type": "text/html; charset=utf-8" };
  const page = /text\/html/.test(request.headers.get("Accept") || "") ? (await opener(request, env)).body : "Not found";
  return new Response(page, { status: 404, headers });
}

export async function handle(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  if (!/^\/[tfj]\//.test(url.pathname)) return missing(request, env);
  const bot = isPreviewBot(request.headers.get("User-Agent"));
  if (!bot) return opener(request, env);

  // A trip: the API's live preview (train or flight, its status now)
  const trip = readTripPath(url.pathname, istToday());
  if (trip) {
    const stop = trip.stop ? `/${trip.stop}` : "";
    try {
      const res = await fetcher(`${API}/s/${trip.mode === "flight" ? "f" : "t"}/${trip.no}/${trip.date}${stop}`, { headers: { "User-Agent": request.headers.get("User-Agent") || "" }, signal: AbortSignal.timeout(PATIENCE) });
      if (res.ok) return new Response(res.body, { status: 200, headers: { ...SECURE, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60", Vary: "User-Agent" } });
    } catch {
      /* the plain words below */
    }
    const title = trip.mode === "flight" ? `Flight ${trip.no.replace(/^([A-Z0-9]{2})/, "$1 ")}` : `Train ${trip.no}`;
    return previewPage({ title, line: "Follow it live on Track.", image: `${SITE}/share-${trip.mode === "flight" ? "flight" : "train"}.jpg`, to: url.href });
  }

  // A journey: its name and legs, from the short link (the whole journey after # never reaches here)
  const j = /^\/j\/([0-9A-Za-z]{7})\/?$/.exec(url.pathname);
  if (j) {
    try {
      const res = await fetcher(`${API}/api/short?id=${j[1]}`, { headers: { Origin: SITE }, signal: AbortSignal.timeout(PATIENCE) });
      const got = res.ok ? await res.json() : null;
      const legs = Array.isArray(got?.data?.legs) ? got.data.legs : [];
      if (got?.kind === "journey" && legs.length) {
        const a = legs[0]?.from?.name;
        const z = legs.at(-1)?.to?.name;
        return previewPage({ title: String(got.data.name || "A journey").slice(0, 60), line: `${a && z ? `${a} to ${z}, ` : ""}${legs.length} leg${legs.length === 1 ? "" : "s"}. See it on Track.`, image: `${SITE}/Track.jpg`, to: url.href });
      }
    } catch {
      /* the plain words below */
    }
    return previewPage({ title: "A journey on Track", line: "Every leg of a trip, on one map.", image: `${SITE}/Track.jpg`, to: url.href });
  }
  return opener(request, env);
}

export default { fetch: (request, env) => handle(request, env) };

// The picture that goes with a shared trip: a boarding pass (1080 x 1350, a phone-shaped
// portrait that chat apps show large). Drawn from the live screen's summary plus your saved
// trip, if there is one: whose trip it is and their photo, coach and seat, the stop you get off at.
//
// A pass in night blue, its line drawn as Track's six tracks. The same whatever Track is wearing, so
// it reads the same in any chat.

const W = 1080;
const H = 1350;
const C = {
  paper: "#f2f5f8",
  card: "#ffffff",
  ink: "#0b1020",
  soft: "#566074",
  hair: "#d5dbe6",
  pass: "#0d1033",
  good: "#0c6b45",
  fair: "#8a4b00",
  bad: "#b3123a",
};
import { GROUND, lift, TEE, TRACK, TRACKS } from "./mark.js";
const TONE = { ok: C.good, early: C.good, good: C.good, info: C.soft, accent: C.good, late: C.fair, warn: C.fair, bad: C.bad };
const F = (size, weight = 700) => `${weight} ${size}px "Geist Variable", system-ui, sans-serif`;
// Lucide's plane and train, the ones used all over Track (ISC)
const PLANE = "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z";
const TRAIN = "M8 3.1V7a4 4 0 0 0 8 0V3.1M9 15l-1-1M15 15l1-1M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5ZM8 19l-2 3M16 19l2 3";

/**
 * summary (from train.js or flight.js, enriched in main.js):
 *   mode, kicker, subtitle, fromCode, fromName, fromTime, toCode, toName, toTime,
 *   fraction (0..1), status { text, cls }, fields [{ label, value }], now, updated,
 *   who ("Mum" or null), photo (data URL or null), day
 */
export async function renderShareImage(s) {
  try {
    await Promise.all([document.fonts.load(F(100, 800)), document.fonts.load(F(40, 600))]);
  } catch {
    /* system fonts still work */
  }
  const photo = s.photo ? await loadImage(s.photo).catch(() => null) : null;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const pass = C.pass;

  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, W, H);

  // Header: which train or flight
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = C.ink;
  ctx.font = F(44, 800);
  ctx.fillText(fit(ctx, s.kicker || "", W - 120), 60, 118);
  ctx.fillStyle = C.soft;
  ctx.font = F(32, 600);
  ctx.fillText(fit(ctx, s.subtitle || "", W - 120), 60, 168);

  // The pass, drawn on its own layer so the notches are real holes
  const px = 60;
  const py = 220;
  const pw = W - 120;
  const topH = 560;
  const stubH = 330;
  const layer = document.createElement("canvas");
  layer.width = W;
  layer.height = H;
  const l = layer.getContext("2d");
  l.fillStyle = pass;
  round(l, px, py, pw, topH + stubH, 56);
  l.fill();
  l.save();
  round(l, px, py, pw, topH + stubH, 56);
  l.clip();
  l.fillStyle = C.card;
  l.fillRect(px, py + topH, pw, stubH);
  l.restore();
  // the six tracks at the tear, then the perforation
  TRACKS.forEach((c, i) => ((l.fillStyle = c), l.fillRect(px, py + topH - 24 + i * 4, pw, 4.5)));
  l.fillStyle = C.hair;
  for (let x = px + 44; x < px + pw - 44; x += 28) l.fillRect(x, py + topH + 8, 14, 4);
  l.globalCompositeOperation = "destination-out";
  for (const cx of [px, px + pw]) {
    l.beginPath();
    l.arc(cx, py + topH, 30, 0, Math.PI * 2);
    l.fill();
  }
  l.globalCompositeOperation = "source-over";
  ctx.save();
  ctx.shadowColor = "rgba(13, 16, 51, 0.22)";
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();

  // Top of the pass: their face (or the mark), whose trip, the day, and how it's going
  const fx = px + 56;
  const fy = py + 84;
  if (photo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(fx + 34, fy, 34, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(photo, fx, fy - 34, 68, 68);
    ctx.restore();
    ring(ctx, fx + 34, fy, 34, "rgba(255,255,255,0.9)", 4);
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    round(ctx, fx, fy - 34, 68, 68, 20);
    ctx.fill();
    glyph(ctx, s.mode, fx + 14, fy - 20, 40, "#ffffff");
  }
  ctx.fillStyle = "rgba(255,255,255,0.78)";
  ctx.font = F(28, 500);
  ctx.fillText(s.who ? `${s.who}'s ${s.mode}` : `${s.mine ? "Your" : "Live"} ${s.mode}`, fx + 92, fy - 4);
  ctx.fillStyle = "#ffffff";
  ctx.font = F(30, 700);
  ctx.fillText(fit(ctx, s.day || "", 400), fx + 92, fy + 34);
  if (s.status?.text) {
    ctx.font = F(32, 800);
    const tw = Math.min(360, ctx.measureText(s.status.text).width);
    const cw = tw + 56;
    const cx = px + pw - 56 - cw;
    ctx.fillStyle = "#ffffff";
    round(ctx, cx, fy - 32, cw, 64, 32);
    ctx.fill();
    ctx.fillStyle = TONE[s.status.cls] || C.ink;
    ctx.fillText(fit(ctx, s.status.text, 360), cx + 28, fy + 12);
  }

  // Codes, big
  const codeY = py + 300;
  const half = pw / 2 - 80;
  const size = Math.min(shrink(ctx, s.fromCode || "", half, (n) => F(n, 800), 168, 80), shrink(ctx, s.toCode || "", half, (n) => F(n, 800), 168, 80));
  ctx.fillStyle = "#ffffff";
  ctx.font = F(size, 800);
  ctx.fillText(s.fromCode || "", px + 52, codeY);
  ctx.textAlign = "right";
  ctx.fillText(s.toCode || "", px + pw - 52, codeY);
  ctx.textAlign = "left";

  // The route: dashed, filled to where it is now, the train or plane on it
  const ry = codeY + 62;
  const rx0 = px + 60;
  const rx1 = px + pw - 60;
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 5;
  ctx.setLineDash([16, 14]);
  line(ctx, rx0, ry, rx1, ry);
  ctx.setLineDash([]);
  const f = Math.min(1, Math.max(0, Number(s.fraction) || 0));
  const vx = rx0 + (rx1 - rx0) * f;
  if (f > 0) {
    ctx.lineWidth = 4.5;
    TRACKS.forEach((c, i) => ((ctx.strokeStyle = c), line(ctx, rx0, ry - 10 + i * 4, vx, ry - 10 + i * 4)));
  }
  for (const x of [rx0, rx1]) {
    ctx.beginPath();
    ctx.arc(x, ry, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(vx, ry, 32, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ring(ctx, vx, ry, 32, pass, 6);
  glyph(ctx, s.mode, vx - 18, ry - 18, 36, C.ink);

  // Places and times
  const nameY = ry + 84;
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = F(32, 600);
  ctx.fillText(fit(ctx, s.fromName || "", half + 40), px + 56, nameY);
  ctx.textAlign = "right";
  ctx.fillText(fit(ctx, s.toName || "", half + 40), px + pw - 56, nameY);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  timeText(ctx, s.fromTime, px + 56, nameY + 66, "left");
  timeText(ctx, s.toTime, px + pw - 56, nameY + 66, "right");

  // The stub: the details you'd show someone
  const sy = py + topH + 76;
  const fields = (s.fields || []).filter((x) => x && x.value).slice(0, 3);
  if (fields.length) {
    const colW = (pw - 112) / fields.length;
    fields.forEach((x, i) => {
      const cx = px + 56 + colW * i;
      ctx.fillStyle = C.soft;
      ctx.font = F(28, 500);
      ctx.fillText(x.label, cx, sy);
      ctx.fillStyle = C.ink;
      ctx.font = F(shrink(ctx, String(x.value), colW - 24, (n) => F(n, 800), 64, 34), 800);
      ctx.fillText(String(x.value), cx, sy + 70);
    });
  }
  if (s.now) {
    ctx.fillStyle = C.ink;
    ctx.font = F(32, 600);
    wrap(ctx, s.now, px + 56, fields.length ? sy + 150 : sy + 24, pw - 112, 44, fields.length ? 2 : 4);
  }

  // Footer
  const by = H - 92;
  logo(ctx, 60, by - 52, 76);
  ctx.fillStyle = C.ink;
  ctx.font = F(36, 800);
  ctx.fillText("Follow it live on Track", 160, by - 10);
  ctx.fillStyle = C.soft;
  ctx.font = F(28, 600);
  ctx.fillText("trackapp.dev", 160, by + 28);
  if (s.updated) {
    ctx.textAlign = "right";
    ctx.fillText(s.updated, W - 60, by + 28);
    ctx.textAlign = "left";
  }

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}

function timeText(ctx, t, x, y, align) {
  const [digits, ampm] = String(t || "--:--").split(" ");
  ctx.font = F(64, 800);
  const dw = ctx.measureText(digits).width;
  ctx.font = F(30, 800);
  const aw = ampm ? ctx.measureText(ampm).width + 10 : 0;
  const start = align === "right" ? x - dw - aw : x;
  ctx.textAlign = "left";
  ctx.font = F(64, 800);
  ctx.fillText(digits, start, y);
  if (ampm) {
    ctx.font = F(30, 800);
    ctx.fillText(ampm, start + dw + 10, y);
  }
}

/** An icon in lines, as Lucide draws them. */
function glyph(ctx, mode, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.setLineDash([]);
  ctx.stroke(new Path2D(mode === "flight" ? PLANE : TRAIN));
  ctx.restore();
}

/** Track's mark (js/mark.js) in its rounded square. */
function logo(ctx, x, y, size) {
  ctx.save();
  round(ctx, x, y, size, size, size * 0.225);
  ctx.clip();
  ctx.translate(x, y);
  ctx.scale(size / 512, size / 512);
  ctx.fillStyle = GROUND.base;
  ctx.fillRect(0, 0, 512, 512);
  for (const [c, px, py, r, o] of GROUND.clouds) {
    const g = ctx.createRadialGradient(px * 5.12, py * 5.12, 0, px * 5.12, py * 5.12, r * 5.12);
    [[0, o], [0.45, o / 2], [1, 0]].forEach(([at, a]) => g.addColorStop(at, c + Math.round(a * 255).toString(16).padStart(2, "0")));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  }
  ctx.lineWidth = TRACK + 0.7;
  lift().forEach((d, i) => ((ctx.strokeStyle = TRACKS[i]), ctx.stroke(new Path2D(d))));
  ctx.lineWidth = TEE.width;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#fff";
  ctx.stroke(new Path2D(TEE.d));
  ctx.restore();
}

function ring(ctx, x, y, r, color, w) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

function wrap(ctx, text, x, y, maxW, lh, maxLines) {
  const words = String(text).split(/\s+/);
  let lineText = "";
  let n = 0;
  for (let i = 0; i < words.length; i++) {
    const test = lineText ? `${lineText} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxW && lineText) {
      if (n === maxLines - 1) return void ctx.fillText(fit(ctx, `${lineText} ${words.slice(i).join(" ")}`, maxW), x, y + n * lh);
      ctx.fillText(lineText, x, y + n * lh);
      n++;
      lineText = words[i];
    } else lineText = test;
  }
  if (lineText) ctx.fillText(lineText, x, y + n * lh);
}

function loadImage(src) {
  return new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = no;
    img.src = src;
  });
}

function round(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function shrink(ctx, text, maxW, font, start, min) {
  let size = start;
  ctx.font = font(size);
  while (size > min && ctx.measureText(text).width > maxW) {
    size -= 4;
    ctx.font = font(size);
  }
  return size;
}

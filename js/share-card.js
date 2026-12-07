// The picture that goes with a shared trip: a boarding pass (1080 x 1350, a phone-shaped
// portrait that chat apps show large). Drawn from the live screen's summary plus your saved
// trip, if there is one: whose trip it is and their photo, coach and seat, the stop you get off at.
//
// Colours are the app's palette, the font is Manrope, and it's always the light look so it
// reads the same in any chat.

const W = 1080;
const H = 1350;
const C = {
  paper: "#eee8dc",
  card: "#fbfbf9",
  ink: "#302e2d",
  soft: "#5b5545",
  hair: "#ded3b5",
  sand: "#e3bd90",
  train: "#3c4d3a",
  flight: "#675547",
  good: "#3c4d3a",
  fair: "#a57956",
  bad: "#743b30",
};
const TONE = { ok: C.good, early: C.good, good: C.good, info: C.soft, accent: C.good, late: C.fair, warn: C.fair, bad: C.bad };
const F = (size, weight = 700) => `${weight} ${size}px Manrope, system-ui, sans-serif`;
const PLANE =
  "M12 2c.9 0 1.4 1.8 1.4 3.2v4.3l7.6 4.5v2.2l-7.6-2.5v4.6l2.5 2v1.7l-3.9-1.2-3.9 1.2v-1.7l2.5-2v-4.6L3 16.2V14l7.6-4.5V5.2C10.6 3.8 11.1 2 12 2z";
const TRAIN = "M8 3h8a4 4 0 0 1 4 4v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a4 4 0 0 1 4-4zm-1 5v3h10V8zm1.5 6.2a1.3 1.3 0 1 0 0 .1zm7 0a1.3 1.3 0 1 0 0 .1zM8 18l-2 3h2.4l1.4-2zm8 0l2 3h-2.4l-1.4-2z";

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
  const pass = s.mode === "flight" ? C.flight : C.train;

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
  // a sand rule at the tear, then the perforation
  l.fillStyle = C.sand;
  l.fillRect(px, py + topH - 6, pw, 6);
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
  ctx.shadowColor = "rgba(48, 46, 45, 0.16)";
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
    glyph(ctx, s.mode, fx + 14, fy - 20, 40, "#ffffff", s.mode === "flight");
  }
  ctx.fillStyle = "rgba(255,255,255,0.78)";
  ctx.font = F(26, 800);
  spaced(ctx, (s.who ? `${s.who}'s ${s.mode}` : `${s.mine ? "Your" : "Live"} ${s.mode}`).toUpperCase(), fx + 92, fy - 4, 2.5);
  ctx.fillStyle = "#ffffff";
  ctx.font = F(30, 700);
  ctx.fillText(fit(ctx, s.day || "", 400), fx + 92, fy + 34);
  if (s.status?.text) {
    ctx.font = F(32, 800);
    const tw = Math.min(360, ctx.measureText(s.status.text).width);
    const cw = tw + 56;
    const cx = px + pw - 56 - cw;
    ctx.fillStyle = "#f8f7f3";
    round(ctx, cx, fy - 32, cw, 64, 32);
    ctx.fill();
    ctx.fillStyle = TONE[s.status.cls] || C.ink;
    ctx.fillText(fit(ctx, s.status.text, 360), cx + 28, fy + 12);
  }

  // Codes, big, in sand
  const codeY = py + 300;
  const half = pw / 2 - 80;
  const size = Math.min(shrink(ctx, s.fromCode || "", half, (n) => F(n, 800), 168, 80), shrink(ctx, s.toCode || "", half, (n) => F(n, 800), 168, 80));
  ctx.fillStyle = C.sand;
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
    ctx.strokeStyle = C.sand;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    line(ctx, rx0, ry, vx, ry);
  }
  for (const x of [rx0, rx1]) {
    ctx.beginPath();
    ctx.arc(x, ry, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(vx, ry, 32, 0, Math.PI * 2);
  ctx.fillStyle = C.sand;
  ctx.fill();
  ring(ctx, vx, ry, 32, pass, 6);
  glyph(ctx, s.mode, vx - 18, ry - 18, 36, C.ink, s.mode === "flight");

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
      ctx.font = F(24, 800);
      spaced(ctx, x.label.toUpperCase(), cx, sy, 2.5);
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
  ctx.fillStyle = pass;
  round(ctx, 60, by - 52, 76, 76, 24);
  ctx.fill();
  glyph(ctx, s.mode, 78, by - 34, 40, "#ffffff", s.mode === "flight");
  ctx.fillStyle = C.ink;
  ctx.font = F(36, 800);
  ctx.fillText("Follow it live on Track", 160, by - 10);
  ctx.fillStyle = C.soft;
  ctx.font = F(28, 600);
  ctx.fillText("parth8.github.io/track", 160, by + 28);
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

function glyph(ctx, mode, x, y, size, color, rotate = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  if (rotate) {
    ctx.translate(12, 12);
    ctx.rotate(Math.PI / 2);
    ctx.translate(-12, -12);
  }
  ctx.fillStyle = color;
  ctx.fill(new Path2D(mode === "flight" ? PLANE : TRAIN), "evenodd");
  ctx.restore();
}

function ring(ctx, x, y, r, color, w) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

function spaced(ctx, text, x, y, gap) {
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + gap;
  }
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

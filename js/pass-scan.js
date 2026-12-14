// Reading a boarding pass: from a screenshot or photo, the PDF an airline emails, an Apple Wallet
// file (.pkpass), or the camera pointed at a printout or another phone. Everything happens on this
// phone: the pass never leaves it. The barcode readers load only when you add a pass.
//
// Readers: the phone's own (BarcodeDetector, on Android) when it has one, else zxing (vendored).
// PDFs: pdf.js (vendored) draws each page, then the same readers look at it.
// Drawing a pass's barcode again, crisp: bwip-js (vendored), once, when the pass is saved.

import { parseBcbp } from "./bcbp.js";

const here = (path) => new URL(path, import.meta.url).href;
const loaded = new Map();
/** A classic script from vendor/, once. */
function script(path, global) {
  if (window[global]) return Promise.resolve(window[global]);
  if (!loaded.has(path))
    loaded.set(
      path,
      new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = here(path);
        s.async = true;
        s.onload = () => (window[global] ? resolve(window[global]) : reject(new Error(`${global} didn't load`)));
        s.onerror = () => (loaded.delete(path), reject(new Error(`Couldn't load ${path}`)));
        document.head.append(s);
      })
    );
  return loaded.get(path);
}
const zxing = () => script("../vendor/zxing/zxing.min.js", "ZXing");
const bwip = () => script("../vendor/bwip-js/bwip-js.min.js", "bwipjs");

const FORMATS = ["qr_code", "aztec", "pdf417", "data_matrix"];

/** The phone's own barcode reader, if it reads the codes boarding passes use. */
let nativeReader;
async function native() {
  if (nativeReader !== undefined) return nativeReader;
  nativeReader = null;
  try {
    if ("BarcodeDetector" in window) {
      const have = await window.BarcodeDetector.getSupportedFormats();
      const want = FORMATS.filter((f) => have.includes(f));
      if (want.includes("qr_code") && want.includes("aztec") && want.includes("pdf417")) nativeReader = new window.BarcodeDetector({ formats: want });
    }
  } catch {
    nativeReader = null;
  }
  return nativeReader;
}

const ZX_NAME = { QR_CODE: "qr_code", AZTEC: "aztec", PDF_417: "pdf417", DATA_MATRIX: "data_matrix" };

/** Read every barcode on a canvas: [{ text, format }]. */
async function readCanvas(canvas, { quick = false } = {}) {
  const out = [];
  const n = await native();
  if (n) {
    try {
      for (const c of await n.detect(canvas)) out.push({ text: c.rawValue, format: c.format });
    } catch {
      /* fall through to zxing */
    }
    if (out.length) return out;
  }
  const ZX = await zxing();
  const hints = new Map();
  hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.QR_CODE, ZX.BarcodeFormat.AZTEC, ZX.BarcodeFormat.PDF_417, ZX.BarcodeFormat.DATA_MATRIX]);
  hints.set(ZX.DecodeHintType.TRY_HARDER, true);
  const reader = new ZX.MultiFormatReader();
  reader.setHints(hints);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const tryOne = (w, h, data) => {
    const lum = new ZX.RGBLuminanceSource(toLuma(data, w, h), w, h);
    for (const Bin of [ZX.HybridBinarizer, ZX.GlobalHistogramBinarizer]) {
      try {
        const r = reader.decode(new ZX.BinaryBitmap(new Bin(lum)), hints);
        return { text: r.getText(), format: ZX_NAME[ZX.BarcodeFormat[r.getBarcodeFormat()]] || "qr_code" };
      } catch {
        /* next */
      }
    }
    return null;
  };
  // The camera: you hold the code inside the frame, so only the middle of the picture, scaled
  // down, with one binarizer. A frame then takes tens of milliseconds, not over a second.
  if (quick) {
    const W0 = canvas.width;
    const H0 = canvas.height;
    const side = Math.round(Math.min(W0, H0) * 0.8);
    // The middle square (QR, Aztec), then a wide band across the middle (PDF417 is long and flat)
    const areas = [
      [Math.round((W0 - side) / 2), Math.round((H0 - side) / 2), side, side],
      [Math.round(W0 * 0.04), Math.round(H0 * 0.25), Math.round(W0 * 0.92), Math.round(H0 * 0.5)],
    ];
    for (const [x, y, w, h] of areas) {
      const k = Math.min(1, 1000 / Math.max(w, h));
      const tw = Math.max(1, Math.round(w * k));
      const th = Math.max(1, Math.round(h * k));
      const c2 = document.createElement("canvas");
      c2.width = tw;
      c2.height = th;
      const x2 = c2.getContext("2d", { willReadFrequently: true });
      x2.drawImage(canvas, x, y, w, h, 0, 0, tw, th);
      const lum = new ZX.RGBLuminanceSource(toLuma(x2.getImageData(0, 0, tw, th).data, tw, th), tw, th);
      try {
        const r = reader.decode(new ZX.BinaryBitmap(new ZX.HybridBinarizer(lum)), hints);
        return [{ text: r.getText(), format: ZX_NAME[ZX.BarcodeFormat[r.getBarcodeFormat()]] || "qr_code" }];
      } catch {
        /* the next area */
      }
    }
    return [];
  }
  // The whole picture, then smaller (a big screenshot reads better scaled down), then each half
  // (a pass with two codes, or a code that's a small part of an email)
  const W = canvas.width;
  const H = canvas.height;
  const tries = [[0, 0, W, H, 1], [0, 0, W, H, Math.min(1, 1400 / Math.max(W, H))], [0, 0, W, H / 2, 1], [0, H / 2, W, H / 2, 1], [0, 0, W / 2, H, 1], [W / 2, 0, W / 2, H, 1]];
  for (const [x, y, w, h, k] of tries) {
    const tw = Math.max(1, Math.round(w * k));
    const th = Math.max(1, Math.round(h * k));
    let data;
    if (k === 1) data = ctx.getImageData(Math.round(x), Math.round(y), Math.round(w), Math.round(h)).data;
    else {
      const c2 = document.createElement("canvas");
      c2.width = tw;
      c2.height = th;
      c2.getContext("2d").drawImage(canvas, x, y, w, h, 0, 0, tw, th);
      data = c2.getContext("2d").getImageData(0, 0, tw, th).data;
    }
    const r = tryOne(k === 1 ? Math.round(w) : tw, k === 1 ? Math.round(h) : th, data);
    if (r) return [r];
  }
  // A small code on a big page (an emailed pass: the code's a corner of it). Some readers (Aztec)
  // lose it among the text, so look at overlapping windows across the page, each enlarged.
  for (const frac of [0.5, 0.34]) {
    const size = Math.round(Math.min(W, H) * frac) || 1;
    const step = Math.max(1, Math.round(size / 2));
    for (let y = 0; y + size <= H + step / 2; y += step)
      for (let x = 0; x + size <= W + step / 2; x += step) {
        const cw = Math.min(size, W - x);
        const ch = Math.min(size, H - y);
        if (cw < 40 || ch < 40) continue;
        const k = Math.min(3, 640 / Math.max(cw, ch));
        const tw = Math.round(cw * k);
        const th = Math.round(ch * k);
        const c2 = document.createElement("canvas");
        c2.width = tw;
        c2.height = th;
        const x2 = c2.getContext("2d", { willReadFrequently: true });
        x2.imageSmoothingEnabled = false;
        x2.drawImage(canvas, x, y, cw, ch, 0, 0, tw, th);
        const r = tryOne(tw, th, x2.getImageData(0, 0, tw, th).data);
        if (r) return [r];
      }
  }
  return out;
}

function toLuma(rgba, w, h) {
  const out = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    // a light grey code on white (a faded wallet screenshot) is pushed darker
    const l = (rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114) | 0;
    out[j] = rgba[i + 3] < 128 ? 255 : l;
  }
  return out;
}

function canvasOf(img, scale = 1) {
  const c = document.createElement("canvas");
  c.width = Math.round((img.naturalWidth || img.width) * scale);
  c.height = Math.round((img.naturalHeight || img.height) * scale);
  const x = c.getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

async function imageFrom(blob) {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(blob);
    } catch {
      /* use an <img> */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Pages of a PDF as canvases (the first three: a pass is rarely further in). */
async function pdfPages(blob) {
  const pdfjs = await import(here("../vendor/pdfjs/pdf.min.mjs"));
  pdfjs.GlobalWorkerOptions.workerSrc = here("../vendor/pdfjs/pdf.worker.min.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(3, doc.numPages); i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 3 });
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    pages.push(c);
  }
  return pages;
}

/* ---------- Apple Wallet files: a zip with pass.json inside ---------- */

async function unzipFile(buf, wanted) {
  const v = new DataView(buf);
  // The end of the central directory, from the back
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) (eocd = i), (i = -1);
  if (eocd < 0) return null;
  let p = v.getUint32(eocd + 16, true);
  const count = v.getUint16(eocd + 10, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) return null;
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    if (name === wanted) {
      const lNameLen = v.getUint16(local + 26, true);
      const lExtraLen = v.getUint16(local + 28, true);
      const data = new Uint8Array(buf, local + 30 + lNameLen + lExtraLen, size);
      if (method === 0) return dec.decode(data);
      if (method === 8 && "DecompressionStream" in window) {
        const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
        return dec.decode(out);
      }
      return null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

const PK_FORMAT = { PKBarcodeFormatQR: "qr_code", PKBarcodeFormatAztec: "aztec", PKBarcodeFormatPDF417: "pdf417", PKBarcodeFormatCode128: "code128" };

async function fromPkpass(blob) {
  const json = await unzipFile(await blob.arrayBuffer(), "pass.json");
  if (!json) return [];
  const pass = JSON.parse(json);
  const codes = [...(pass.barcodes || []), pass.barcode].filter((b) => b?.message);
  return codes.slice(0, 1).map((b) => ({ text: b.message, format: PK_FORMAT[b.format] || "qr_code" }));
}

/**
 * Read a file someone picked: { passes: [{ text, format, parsed }], note } where `parsed` is the
 * boarding pass (or null for a code that isn't one).
 */
export async function readFile(file) {
  const name = (file.name || "").toLowerCase();
  let codes = [];
  if (name.endsWith(".pkpass") || file.type === "application/vnd.apple.pkpass") codes = await fromPkpass(file);
  else if (file.type === "application/pdf" || name.endsWith(".pdf")) {
    for (const page of await pdfPages(file)) {
      codes.push(...(await readCanvas(page)));
      if (codes.some((c) => parseBcbp(c.text))) break;
    }
  } else {
    const img = await imageFrom(file);
    codes = await readCanvas(canvasOf(img));
    // a small code in a big photo: try it larger
    if (!codes.length && Math.max(img.width, img.height) < 1600) codes = await readCanvas(canvasOf(img, 2));
  }
  return codes.map((c) => ({ ...c, parsed: parseBcbp(c.text) }));
}

/** Read whatever someone pasted: the barcode's text itself (some apps let you copy it). */
export function readText(text) {
  const parsed = parseBcbp(String(text || "").trim());
  return parsed ? [{ text: parsed.raw, format: "qr_code", parsed }] : [];
}

/**
 * Scan with the camera into `video`. Calls onFound({ text, format, parsed }) once, for the first
 * boarding pass it sees. Returns stop().
 */
export async function scanCamera(video, onFound) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  video.srcObject = stream;
  video.setAttribute("playsinline", "");
  video.muted = true;
  await video.play();
  let live = true;
  const canvas = document.createElement("canvas");
  const tick = async () => {
    if (!live) return;
    if (video.videoWidth) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d", { willReadFrequently: true }).drawImage(video, 0, 0);
      const t0 = performance.now();
      const found = (await readCanvas(canvas, { quick: true }).catch(() => [])).map((c) => ({ ...c, parsed: parseBcbp(c.text) })).find((c) => c.parsed);
      if (found && live) {
        stop();
        onFound(found);
        return;
      }
      // A slow phone: look less often, so the page keeps up with your hand
      return void setTimeout(tick, Math.max(250, (performance.now() - t0) * 2));
    }
    setTimeout(tick, 250);
  };
  const stop = () => {
    live = false;
    for (const t of stream.getTracks()) t.stop();
    video.srcObject = null;
  };
  tick();
  return stop;
}

const BWIP_ID = { qr_code: "qrcode", aztec: "azteccode", pdf417: "pdf417", data_matrix: "datamatrix" };

/**
 * The pass's barcode, drawn again from its text: sharp black on white whatever the source
 * looked like (a faded screenshot, a photo at an angle). A PNG data URL, kept with the pass so
 * it shows with no signal.
 */
export async function drawBarcode(text, format = "qr_code") {
  const B = await bwip();
  const canvas = document.createElement("canvas");
  const bcid = BWIP_ID[format] || "qrcode";
  B.toCanvas(canvas, { bcid, text, scale: bcid === "pdf417" ? 3 : 6, ...(bcid === "pdf417" ? { columns: 6, rowmult: 2 } : {}), paddingwidth: 0, paddingheight: 0, backgroundcolor: "FFFFFF" });
  return canvas.toDataURL("image/png");
}

/** One camera frame, read the camera's quick way (for tests, and anything else holding a frame). */
export const readFrame = (canvas) => readCanvas(canvas, { quick: true });

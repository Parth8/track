/**
 * Contact cards (.vcf, vCard 2.1, 3.0 and 4.0), as iPhone Contacts exports them (one contact
 * shared, or a whole list: Lists, touch and hold, Export) and as Android and Google export them.
 *
 * Only a name and a photo are read. Phone numbers, emails, addresses and everything else in the
 * file are skipped, never kept, never sent anywhere.
 *
 * parseVCards(text) -> [{ name, photo: { type, base64 } | null }]
 */

const MAX_CARDS = 300;

/** Undo line folding: a line starting with a space or tab continues the one before. */
function unfold(text) {
  const lines = String(text)
    .replace(/\r\n?/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
  // vCard 2.1 quoted-printable soft breaks: "=" at the end of a quoted-printable line only
  // (a base64 photo can end in "=" too, and that's padding)
  const out = [];
  for (const line of lines) {
    const prev = out.length - 1;
    if (prev >= 0 && out[prev].endsWith("=") && /^[^:]*QUOTED-PRINTABLE/i.test(out[prev])) out[prev] = out[prev].slice(0, -1) + line;
    else out.push(line);
  }
  return out.join("\n");
}

function decodeQP(s, charset = "utf-8") {
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(s.charCodeAt(i) & 0xff);
  }
  try {
    return new TextDecoder(charset).decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  }
}

const unescape = (s) => s.replace(/\\n/gi, " ").replace(/\\([,;:\\])/g, "$1");

/** "FN;CHARSET=UTF-8:Riya" -> { key: "FN", params: { CHARSET: "UTF-8" }, value: "Riya" } */
function parseLine(line) {
  const colon = line.indexOf(":");
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [rawKey, ...rest] = head.split(";");
  const key = rawKey.replace(/^item\d+\./i, "").toUpperCase();
  const params = {};
  for (const p of rest) {
    const eq = p.indexOf("=");
    if (eq < 0) params[p.toUpperCase()] = true; // 2.1: "PHOTO;JPEG;BASE64:"
    else params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { key, params, value };
}

function text(entry) {
  if (!entry) return "";
  const enc = String(entry.params.ENCODING || "").toUpperCase();
  const raw = enc === "QUOTED-PRINTABLE" || entry.params["QUOTED-PRINTABLE"] ? decodeQP(entry.value, entry.params.CHARSET || "utf-8") : entry.value;
  return unescape(raw).replace(/\s+/g, " ").trim();
}

function photoOf(entry) {
  if (!entry) return null;
  const v = entry.value.trim();
  // vCard 4.0: a data: URI
  const m = /^data:(image\/[a-z0-9.+-]+)?(;[^,]*)?,(.*)$/i.exec(v);
  if (m) return /;base64/i.test(m[2] || "") ? clean(m[1] || "image/jpeg", m[3]) : null;
  // 2.1 / 3.0: inline base64. A web address is skipped: we don't fetch anything.
  const p = entry.params;
  const b64 = /^(B|BASE64)$/i.test(String(p.ENCODING || "")) || p.BASE64 || p.B;
  if (!b64 || /^https?:/i.test(v)) return null;
  const t = String(p.TYPE || Object.keys(p).find((k) => /^(JPEG|JPG|PNG|GIF|HEIC|WEBP)$/i.test(k)) || "JPEG").toLowerCase();
  return clean(`image/${t === "jpg" ? "jpeg" : t}`, v);
}

function clean(type, base64) {
  const b = String(base64).replace(/\s+/g, "");
  return b.length > 40 && /^[A-Za-z0-9+/]+=*$/.test(b) ? { type, base64: b } : null;
}

export function parseVCards(input) {
  const out = [];
  const blocks = unfold(input).split(/^BEGIN:VCARD\s*$/im).slice(1);
  for (const block of blocks.slice(0, MAX_CARDS)) {
    const lines = block.split(/^END:VCARD\s*$/im)[0].split("\n").map(parseLine).filter(Boolean);
    const get = (k) => lines.find((l) => l.key === k);
    let name = text(get("NICKNAME")) || text(get("FN"));
    if (!name) {
      // N: Family;Given;Additional;Prefix;Suffix
      const n = text(get("N")).split(";");
      name = [n[1], n[0]].filter(Boolean).join(" ").trim();
    }
    if (!name) name = text(get("ORG")).split(";")[0];
    name = name.slice(0, 24).trim();
    if (!name) continue;
    out.push({ name, photo: photoOf(get("PHOTO")) });
  }
  return out;
}

/** base64 photo -> Blob, for shrinking */
export function photoBlob(photo) {
  const bin = atob(photo.base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: photo.type });
}

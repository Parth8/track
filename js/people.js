/**
 * You and the people whose trips you follow: a name and, if you add one, a photo.
 * Everything stays on this phone (localStorage). A photo is shrunk to a 160 px square
 * JPEG first, a few KB, so it's quick to draw on every pass.
 *
 * Picking from your contacts uses the browser's own contact picker, where there is one
 * (Chrome on Android today). You choose one contact; the page only ever sees that
 * contact's name and photo, and keeps a copy here. iPhones don't offer it to web apps,
 * so there you type a name and can add a photo from your library.
 */
import { h, svg } from "./util.js";
import { icons } from "./icons.js";
import { parseVCards, photoBlob } from "./vcard.js";

const read = (k, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false; // private mode or full: the change lasts until the page closes
  }
};

const keyOf = (name) => String(name || "").trim().toLowerCase();

export const myName = () => {
  try {
    return localStorage.getItem("myName") || "";
  } catch {
    return "";
  }
};
export const myPhoto = () => read("myPhoto", null);
export const setMyPhoto = (url) => (url ? write("myPhoto", url) : localStorage.removeItem("myPhoto"));

/** { "mum": { name: "Mum", photo: "data:..." } } */
const text = (v) => typeof v === "string";
/** Only real people: a damaged backup's empty or odd entries are left out. */
export const realPeople = (book) =>
  Object.fromEntries(
    Object.entries(book && typeof book === "object" && !Array.isArray(book) ? book : {})
      .filter(([, p]) => p && text(p.name) && p.name.trim())
      .map(([k, p]) => [k, p.photo != null && !(text(p.photo) && /^(data:image\/|blob:)/.test(p.photo)) ? { ...p, photo: undefined } : p])
  );
export const peopleBook = () => realPeople(read("people", {}));
export const personPhoto = (name) => peopleBook()[keyOf(name)]?.photo || null;
export function setPerson(name, patch) {
  const book = peopleBook();
  const k = keyOf(name);
  if (!k) return false;
  // Photos share the phone's storage with your trips: past about 1.5 MB of people, a new photo
  // isn't kept (the name is), so importing a big contacts file can never crowd trips out
  const roomy = JSON.stringify(book).length < 1_500_000;
  const next = { ...patch };
  if (next.photo && !roomy && !book[k]?.photo) delete next.photo;
  book[k] = { ...(book[k] || {}), name: name.trim(), ...next };
  if (!book[k].photo) delete book[k].photo;
  return write("people", book);
}

export const initials = (name) =>
  String(name || "")
    .trim()
    .split(/\s+/)
    .map((w) => (w.match(/[\p{L}\p{N}]\p{M}*/u) || [""])[0]) // (its first letter: an emoji in a name isn't one, and half of one isn't anything)
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

/**
 * A round face for a trip: yours, or theirs. Photo if there is one, else initials.
 * size: "s" (passes, cards), "m" (rows), "l" (You).
 */
export function avatar(forName = null, { size = "s", label = true } = {}) {
  const mine = !forName;
  const name = mine ? myName() : forName;
  const photo = mine ? myPhoto() : personPhoto(forName);
  const text = initials(name);
  return h(
    "span",
    { class: `face ${size}${mine ? " mine" : " theirs"}`, role: label ? "img" : null, "aria-label": label ? (mine ? "Your trip" : `${forName}'s trip`) : null, "aria-hidden": label ? null : "true" },
    photo ? h("img", { src: photo, alt: "", decoding: "async" }) : text || svg(icons.user)
  );
}

/** Any image file or blob as a small square JPEG data URL, centre-cropped. */
export async function shrinkPhoto(blob, size = 160) {
  if (!blob || !/^image\//.test(blob.type || "image/")) throw new Error("not an image");
  if (blob.size > 25_000_000) throw new Error("too big");
  const bmp = await createImageBitmap(blob).catch(async () => {
    // Older Safari: through an <img>
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  });
  const w = bmp.width;
  const hgt = bmp.height;
  const side = Math.min(w, hgt);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, (w - side) / 2, (hgt - side) / 2, side, side, 0, 0, size, size);
  bmp.close?.();
  return c.toDataURL("image/jpeg", 0.82);
}

/** Can this browser open the phone's contact picker? */
export const canPickContact = () => typeof navigator !== "undefined" && "contacts" in navigator && typeof navigator.contacts?.select === "function";

export function removePerson(name) {
  const book = peopleBook();
  delete book[keyOf(name)];
  return write("people", book);
}

/**
 * Contact cards (.vcf) from your phone's Contacts: each person's name and photo are kept here,
 * nothing else. Returns how many people were added or updated.
 */
export async function importContactFiles(files) {
  let n = 0;
  for (const f of [...files].slice(0, 10)) {
    if (f.size > 30_000_000) continue;
    const cards = parseVCards(await f.text());
    for (const c of cards) {
      let photo = null;
      if (c.photo) photo = await shrinkPhoto(photoBlob(c.photo)).catch(() => null);
      const had = personPhoto(c.name);
      if (setPerson(c.name, photo ? { photo } : had ? { photo: had } : {})) n++;
    }
  }
  return n;
}

/** One contact you choose: { name, photo }; null if you cancel. */
export async function pickContact() {
  if (!canPickContact()) return null;
  let props = ["name"];
  try {
    const ok = await navigator.contacts.getProperties();
    if (ok.includes("icon")) props.push("icon");
  } catch {
    /* name only */
  }
  const [c] = (await navigator.contacts.select(props, { multiple: false })) || [];
  return c ? fromContact(c) : null;
}

/** Several contacts at once (Android): [{ name, photo }] */
export async function pickContacts() {
  if (!canPickContact()) return [];
  const props = ["name"];
  try {
    if ((await navigator.contacts.getProperties()).includes("icon")) props.push("icon");
  } catch {
    /* name only */
  }
  const list = (await navigator.contacts.select(props, { multiple: true })) || [];
  return (await Promise.all(list.map(fromContact))).filter(Boolean);
}

async function fromContact(c) {
  const name = (c.name?.[0] || "").trim().slice(0, 24);
  let photo = null;
  if (c.icon?.[0]) photo = await shrinkPhoto(c.icon[0]).catch(() => null);
  return name ? { name, photo } : null;
}

/** A hidden file input that asks for one photo, shrinks it, and hands it back. */
export function photoInput(onPhoto, onError) {
  const input = h("input", { type: "file", accept: "image/*", class: "sr-only", tabindex: "-1", "aria-hidden": "true" });
  input.addEventListener("change", async () => {
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    try {
      onPhoto(await shrinkPhoto(f));
    } catch {
      onError?.();
    }
  });
  return input;
}

// Static, trusted markup only. Never interpolate data into these strings.
import { platformIcons } from "./icons-platform.js";
const s = (body, vb = "0 0 24 24") =>
  `<svg class="ic" viewBox="${vb}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const icons = {
  back: s('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  next: s('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  // The tab bar
  home: s('<path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-6h-6v6H5.5A1.5 1.5 0 0 1 4 19z"/>'),
  search: s('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>'),
  compass: s('<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>'),
  user: s('<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/>'),
  spark: s('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'),
  trainFront: s('<rect x="6" y="3" width="12" height="13.5" rx="3.5"/><path d="M6 10h12M8.5 20.5l1.5-3M15.5 20.5l-1.5-3"/><path d="M9.5 13.6h.01M14.5 13.6h.01" stroke-width="2.6"/>'),
  plus: s('<path d="M12 5v14M5 12h14"/>'),
  bookmark: s('<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z"/>'),
  trash: s('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
  calendar: s('<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  copy: s('<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>'),
  seat: s('<path d="M7 4v9a2 2 0 0 0 2 2h7l2 5M7 13h9M5 20h3"/>'),
  note: s('<path d="M6 4h9l4 4v12H6z"/><path d="M15 4v4h4M9 12h7M9 16h5"/>'),
  check: s('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  edit: s('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  camera: s('<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.5"/>'),
  scan: s('<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10"/>'),
  ticket: s('<path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2.5a2.5 2.5 0 0 0 0 5V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2.5a2.5 2.5 0 0 0 0-5z"/><path d="M14 5v2M14 11v2M14 17v2"/>'),
    menu: s('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  up: s('<path d="M6 15l6-6 6 6"/>'),
  download: s('<path d="M12 4v11M7 10l5 5 5-5M5 19h14"/>'),
  down: s('<path d="M6 9l6 6 6-6"/>'),
  play: s('<path d="M8 5.5v13l10.5-6.5z"/>'),
  pause: s('<path d="M9 6v12M15 6v12"/>'),
  close: s('<path d="M6 6l12 12M18 6L6 18"/>'),
  share: s('<path d="M12 4v11M7 9l5-5 5 5M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>'),
  swap: s('<path d="M8 20V5M4.5 8.5 8 5l3.5 3.5M16 4v15M12.5 15.5 16 19l3.5-3.5"/>'),
  hash: s('<path d="M9 4 7 20M17 4l-2 16M4.5 9h16M3.5 15h16"/>'),
  addHome: s('<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M12 9v6M9 12h6"/>'),
  // hand-drawn arrows for the pencil notes beside the chai and add-to-home-screen buttons
  scribbleArrow: s('<path pathLength="1" d="M38 13c-8-3.5-19-4-31-.5M13 6.5 6.5 12.6l7.2 4.6"/>', "0 0 40 22"),
  scribbleDown: s('<path pathLength="1" d="M4 3c9 3 13.5 11 11.5 23M10 21.5l5.6 5.2 4.6-6.2"/>', "0 0 26 30"),
  refresh: s('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>'),
  pin: s('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  info: s('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  gate: s('<path d="M4 20V5a1 1 0 0 1 1-1h8v16M13 20h7M9 12h.01"/>'),
  belt: s('<rect x="5" y="7" width="14" height="12" rx="2"/><path d="M9 7V4h6v3M9 11v4M15 11v4"/>'),
  message: s('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>'),
  clock: s('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  cup: s('<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M11 3v3"/>'),
  moonTrain: s('<path d="M4 17h16M7 17l-2 3M17 17l2 3"/><rect x="6" y="5" width="12" height="11" rx="3"/><path d="M9 9h6"/>'),
  coach: s('<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 11h2M11 11h2M15 11h2M6 17v2M18 17v2"/>'),
  fog: s('<path d="M4 9h16M3 13h18M5 17h14"/>'),
  plane: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2c.9 0 1.4 1.8 1.4 3.2v4.3l7.6 4.5v2.2l-7.6-2.5v4.6l2.5 2v1.7l-3.9-1.2-3.9 1.2v-1.7l2.5-2v-4.6L3 16.2V14l7.6-4.5V5.2C10.6 3.8 11.1 2 12 2z"/></svg>',
  plane2: s('<path d="M3 20h18M5 16l3.5-1 3-7 2 .5-1 5.5 5-1.5 1.5-3 1.5.5-1 4.5-13.5 4z"/>'),

  sun: '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="#e3bd90" stroke="#a57956" stroke-width="1.8"/><path d="M12 2.5v2M12 19.5v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.5 12h2M19.5 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" stroke="#a57956" stroke-width="1.8"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="#ded3b5" stroke="#84785f" stroke-width="1.8"/><path d="M17 4.5v2M16 5.5h2" stroke="#84785f" stroke-width="1.6"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7z" fill="#eee8dc" stroke="#84785f" stroke-width="1.8"/></svg>',
  rain: '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 15h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 8a3.5 3.5 0 0 0 1 7z" fill="#eee8dc" stroke="#5b5545" stroke-width="1.8"/><path d="M9 18l-1 2.5M13 18l-1 2.5M17 18l-1 2.5" stroke="#5b5545" stroke-width="1.8"/></svg>',
  storm: '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 14h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 7a3.5 3.5 0 0 0 1 7z" fill="#ded3b5" stroke="#743b30" stroke-width="1.8"/><path d="M12 15l-2 4h3l-2 3.5" stroke="#a57956" stroke-width="1.8"/></svg>',
  snow: '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" aria-hidden="true"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" stroke="#84785f" stroke-width="1.8"/></svg>',
  sunset: '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 17a7 7 0 0 1 14 0z" fill="#e3bd90" stroke="#a57956" stroke-width="1.8"/><path d="M3 20h18M12 4v3M4.9 8.9l1.4 1.4M19.1 8.9l-1.4 1.4" stroke="#a57956" stroke-width="1.8"/></svg>',
};

export const art = {
  train: `<svg viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="16" y="6" width="32" height="40" rx="11" fill="var(--card)" stroke="currentColor" stroke-width="2.2"/>
    <rect x="21" y="13" width="22" height="12" rx="4" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="2.2"/>
    <path d="M32 6v7" stroke="currentColor" stroke-width="2.2"/>
    <circle class="art-light" cx="24" cy="36" r="2.6" fill="#FFD98A" stroke="currentColor" stroke-width="1.6"/>
    <circle class="art-light r" cx="40" cy="36" r="2.6" fill="#FFD98A" stroke="currentColor" stroke-width="1.6"/>
    <path d="M22 46l-7 11M42 46l7 11M11 57h42M17 52h30" stroke="currentColor" stroke-width="2.2"/></svg>`,
  plane: `<svg viewBox="0 0 88 64" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path class="art-cloud" d="M58 22a6 6 0 0 1 11-3a5 5 0 0 1 9 4h-20" fill="var(--card)" stroke="currentColor" stroke-width="2.2"/>
    <path class="art-cloud two" d="M6 46a5 5 0 0 1 9-3a4 4 0 0 1 8 3h-17" fill="var(--card)" stroke="currentColor" stroke-width="2.2"/>
    <path class="art-plane" d="M36 8c2.4 0 3 4 3 7v10l19 11v5l-19-6v11l6 5v4l-9-3-9 3v-4l6-5V30l-19 6v-5l19-11V15c0-3 .6-7 3-7z" fill="var(--card)" stroke="currentColor" stroke-width="2.2"/></svg>`,
  empty: `<svg viewBox="0 0 200 150" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="100" cy="62" r="54" fill="var(--well)"/>
    <path d="M84 26h32a10 10 0 0 1 10 10v38H74V36a10 10 0 0 1 10-10z" fill="var(--card)" stroke="var(--accent)" stroke-width="3"/>
    <rect x="82" y="34" width="36" height="16" rx="5" fill="var(--well)" stroke="var(--accent)" stroke-width="3"/>
    <path d="M80 74l-22 60M120 74l22 60M40 134h120M66 112h68M72 94h56" stroke="var(--line)" stroke-width="3"/></svg>`,
  slow: `<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="14" fill="none" stroke="var(--well)" stroke-width="4"/><path class="arc" d="M18 4a14 14 0 0 1 14 14" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round"/></svg>`,
};

/** WMO weather code to label and icon. */
export function weatherLook(code, isDay = true) {
  if (code == null) return { label: "Weather unavailable", icon: icons.cloud };
  if (code === 0) return { label: isDay ? "clear skies" : "a clear night", icon: isDay ? icons.sun : icons.moon };
  if (code <= 2) return { label: "a few clouds", icon: isDay ? icons.sun : icons.moon };
  if (code === 3) return { label: "overcast", icon: icons.cloud };
  if (code <= 48) return { label: "fog", icon: icons.cloud };
  if (code <= 57) return { label: "drizzle", icon: icons.rain };
  if (code <= 67) return { label: "rain", icon: icons.rain };
  if (code <= 77) return { label: "snow", icon: icons.snow };
  if (code <= 82) return { label: "showers", icon: icons.rain };
  if (code <= 86) return { label: "snow showers", icon: icons.snow };
  return { label: "thunderstorms", icon: icons.storm };
}

const t = (body) =>
  `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

Object.assign(icons, {
  themeLight: t('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.5 12h2M19.5 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>'),
  themeDark: t('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  themeAuto: t('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" stroke="none"/>'),
  // aircraft seen from above, nose up
  jetNarrow: t('<path d="M12 2.5c.8 0 1.3 1.4 1.3 2.6v4.6l7.2 4.1v1.9l-7.2-2.2v4.6l2.3 1.7v1.5L12 20.3l-3.6 1v-1.5l2.3-1.7v-4.6l-7.2 2.2v-1.9l7.2-4.1V5.1c0-1.2.5-2.6 1.3-2.6z"/>'),
  jetWide: t('<path d="M12 2c1.2 0 1.9 1.6 1.9 3v4.3l8.1 4.3v2.1l-8.1-2.3v4.4l2.6 1.9v1.6L12 20.2l-4.5 1.1v-1.6l2.6-1.9v-4.4L2 15.7v-2.1l8.1-4.3V5c0-1.4.7-3 1.9-3z"/><path d="M6.2 12.1v1.6M17.8 12.1v1.6"/>'),
  turboprop: t('<path d="M12 3c.7 0 1.1 1.2 1.1 2.2v4.4h7.4v2h-7.4v5.3l2.2 1.6v1.4L12 19l-3.3.9v-1.4l2.2-1.6v-5.3H3.5v-2h7.4V5.2C10.9 4.2 11.3 3 12 3z"/><path d="M5.5 8.2v3M18.5 8.2v3"/>'),
  route: t('<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6"/>'),
  timer: t('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9.5 2.5h5"/>'),
  desk: t('<path d="M3 11h18M5 11v8M19 11v8M8 7h8l1 4H7l1-4z"/>'),
  terminal: t('<path d="M3 20h18M5 20V9l7-4 7 4v11M9 20v-5h6v5"/>'),
  globe: t('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  offline: t('<path d="M2 8.8a15 15 0 0 1 4.2-2.6M9.3 5.3A15 15 0 0 1 22 8.8M5 12.4a10 10 0 0 1 4-2.1M15 10.4a10 10 0 0 1 4 2M8.5 16a5 5 0 0 1 7 0M12 20h.01M3 3l18 18"/>'),
  signal: t('<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01M2 9a15 15 0 0 1 20 0"/>'),
  tap: t('<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11M12 10.5V9a1.5 1.5 0 0 1 3 0v2M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.9-2.6L4 14.8a1.5 1.5 0 0 1 2.4-1.8L9 15"/>'),
  pushpin: t('<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6zM12 15v6"/>'),
  send: t('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  ends: t('<circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="12" r="2.5"/><path d="M7.5 12h9"/>'),
  distance: t('<path d="M4 7v10M20 7v10M4 12h16"/>'),
  branch: t('<path d="M3 12h5c5 0 4-6 9-6h4M8 12c5 0 4 6 9 6h4M18.5 3.5 21 6l-2.5 2.5M18.5 15.5 21 18l-2.5 2.5"/>'),
  link: t('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  heart: t('<path d="M12 20s-7.5-4.6-7.5-10.1A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>'),
});

/** Rough body type from an aircraft model string. */
export function bodyType(model) {
  const m = (model || "").toUpperCase();
  if (!m) return null;
  if (/ATR|Q400|DASH ?8|DHC|TURBOPROP|SAAB|KING AIR|CARAVAN|TWIN OTTER|DO ?228/.test(m)) return { label: "Turboprop", icon: icons.turboprop };
  if (/A3[3-8]\d|A350|A380|747|767|777|787|A300|A310|MD-11|IL-96/.test(m)) return { label: "Wide-body jet", icon: icons.jetWide };
  if (/E1[79]\d|EMBRAER|CRJ|ERJ|SUPERJET|SSJ|E-JET/.test(m)) return { label: "Regional jet", icon: icons.jetNarrow };
  return { label: "Narrow-body jet", icon: icons.jetNarrow };
}

// Track's own mark (the app icon): the rail line rising into a flight path. Ask Track's face.
// Ask Track's mark: a sand speech bubble on Lunar Green, a dotted route between two stops inside.
export const buddy = () =>
  `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="32" fill="#3c4d3a"/><path d="M19 15h26a8 8 0 0 1 8 8v12a8 8 0 0 1-8 8H30l-9 7.5V43h-2a8 8 0 0 1-8-8V23a8 8 0 0 1 8-8z" fill="#e3bd90"/><path d="M22 34c5-9 10 3 14-4s5-6 6-6" fill="none" stroke="#302e2d" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="0.1 4.2"/><circle cx="21.5" cy="34.5" r="3.4" fill="#302e2d"/><circle cx="43" cy="23.5" r="3.4" fill="none" stroke="#302e2d" stroke-width="2.4"/></svg>`;

// Filled tab icons in Apple's style, for the selected tab on iPhone, iPad and Mac. Drawn for
// Track: Apple's SF Symbols are licensed for apps on Apple platforms only, not the web.
const fill = (body) => `<svg class="ic" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${body}</svg>`;
const appleIcons = {
  homeFill: fill('<path d="M11.1 3.4a1.4 1.4 0 0 1 1.8 0l7.6 6.3c.32.27.5.66.5 1.08V19.5A1.5 1.5 0 0 1 19.5 21H15v-5.5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1V21H4.5A1.5 1.5 0 0 1 3 19.5v-8.72c0-.42.18-.81.5-1.08z"/>'),
  ticketFill: fill('<path d="M5.5 4.5h13A2.5 2.5 0 0 1 21 7v2.2a.6.6 0 0 1-.45.58 2.3 2.3 0 0 0 0 4.44.6.6 0 0 1 .45.58V17a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17v-2.2a.6.6 0 0 1 .45-.58 2.3 2.3 0 0 0 0-4.44A.6.6 0 0 1 3 9.2V7a2.5 2.5 0 0 1 2.5-2.5zm9 2.2v1.6a.75.75 0 0 0 1.5 0V6.7a.75.75 0 0 0-1.5 0zm0 4.5v1.6a.75.75 0 0 0 1.5 0v-1.6a.75.75 0 0 0-1.5 0zm0 4.5v1.6a.75.75 0 0 0 1.5 0v-1.6a.75.75 0 0 0-1.5 0z"/>'),
  searchFill: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.8 15.8 4.2 4.2"/></svg>`,
  compassFill: fill('<path fill-rule="evenodd" d="M12 2.75a9.25 9.25 0 1 1 0 18.5 9.25 9.25 0 0 1 0-18.5zm4.2 5.05-5.5 2.2a1.2 1.2 0 0 0-.67.67l-2.2 5.5a.4.4 0 0 0 .52.52l5.5-2.2a1.2 1.2 0 0 0 .67-.67l2.2-5.5a.4.4 0 0 0-.52-.52zM12 10.8a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z"/>'),
  userFill: fill('<circle cx="12" cy="8.2" r="4.3"/><path d="M4 19.6c1.3-3.9 4.3-5.8 8-5.8s6.7 1.9 8 5.8a1 1 0 0 1-.95 1.4H4.95A1 1 0 0 1 4 19.6z"/>'),
};

// The device's own icon set, chosen before anything is drawn (theme.js sets the platform).
const platform = typeof document !== "undefined" ? document.documentElement?.dataset.platform : "";
if (platform === "android" || platform === "windows") Object.assign(icons, platformIcons[platform]);
else Object.assign(icons, appleIcons);

/**
 * The icon for an action button, from what it says (docs/DESIGN.md, "Main button"): every action
 * shows what it does; a button that only dismisses (Cancel, Not now, Close) shows nothing.
 */
export function actionIcon(label) {
  const t = String(label || "").toLowerCase();
  if (/^(cancel|not now|close|no thanks|dismiss|don't ask)/.test(t)) return null;
  const pick = [
    [/try again|retry|refresh|check again|try another/, "refresh"],
    [/run that started|^try (mon|tue|wed|thu|fri|sat|sun)|usual (timetable|schedule)/, "calendar"],
    [/change|edit/, "edit"],
    [/search|find/, "search"],
    [/timetable|schedule|calendar/, "calendar"],
    [/share/, "share"],
    [/copy/, "copy"],
    [/save|keep/, "bookmark"],
    [/add|new/, "plus"],
    [/delete|remove/, "trash"],
    [/live status|track a |track by/, "signal"],
    [/journey/, "route"],
    [/my trips|trips|booking/, "ticket"],
    [/plane/, "plane"],
    [/train/, "trainFront"],
    [/today|home|back/, "home"],
  ];
  const hit = pick.find(([re]) => re.test(t));
  return hit ? icons[hit[1]] || null : null;
}

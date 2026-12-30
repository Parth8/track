// Track's mark: a round "t" whose crossbar is the six tracks. They come in level, like a train, and lift
// off as they cross it, like a plane. One drawing for the icon, the startup screen, pictures and the app.
// All of it in a 512 by 512 box.

export const TRACKS = ["#2f5dff", "#4fc3ff", "#3fdca4", "#ffd23f", "#ff8a35", "#ff4d6d"];
/** One track's width, a hair over so no line shows between them. */
export const TRACK = 122 / 6;
/** The t: one round stroke. */
export const TEE = { d: "M204 94V316A100 100 0 0 0 304 416H350", width: 76 };
/** What the mark stands on: deep violet, a light violet cloud over its shoulder, magenta low on the right, blue low on the left. */
export const GROUND = { base: "#150c3f", clouds: [["#6b39ff", 8, 8, 70, 0.95], ["#c22b86", 102, 78, 64, 0.9], ["#2440e0", 0, 98, 64, 0.95], ["#1a0f52", 78, 12, 51, 0.9]] }; // colour, x, y, reach (% of the box), strength
/** The six tracks as paths: level from x = `from`, then up and away for `far`. */
export const lift = (from = -20, far = 420) =>
  TRACKS.map((_, i) => {
    const d = (i - 2.5) * TRACK;
    const r = 220 + d;
    const q = (52 * Math.PI) / 180;
    const n = (v) => Math.round(v * 10) / 10;
    return `M${from} ${n(220 + d)}H292A${n(r)} ${n(r)} 0 0 0 ${n(292 + r * Math.sin(q))} ${n(r * Math.cos(q))}l${n(far * Math.cos(q))} ${n(-far * Math.sin(q))}`;
  });
/** The crossbar on its own, where the mark is a letter: the tracks from one side of the t to the other. */
export const bar = () => TRACKS.map((_, i) => `M90 ${Math.round((220 + (i - 2.5) * TRACK) * 10) / 10}H340`);
/** "rack", after it: Comfortaa's own letters (SIL OFL 1.1), as outlines so they're there before any font is. */
export const RACK = ["M463 265Q463 232 479 206Q495 180 523 164Q550 149 584 149Q617 149 633 160Q649 170 645 185Q644 193 639 197Q634 201 628 202Q622 203 615 202Q580 195 552 201Q523 207 507 223Q491 240 491 265ZM463 454Q450 454 443 447Q436 440 436 426V180Q436 166 443 159Q450 152 463 152Q477 152 484 159Q491 166 491 180V426Q491 440 484 447Q477 454 463 454Z", "M830 456Q790 456 758 436Q726 416 707 382Q688 347 688 303Q688 259 709 225Q729 190 763 170Q798 150 841 150Q884 150 918 170Q952 190 973 225Q993 260 993 303H971Q971 347 953 381Q934 416 902 436Q870 456 830 456ZM841 407Q869 407 891 393Q913 379 926 356Q939 332 939 303Q939 273 926 250Q913 227 891 213Q869 200 841 200Q813 200 791 213Q769 227 756 250Q743 273 743 303Q743 333 756 356Q769 379 791 393Q813 407 841 407ZM965 455Q952 455 944 447Q936 439 936 426V342L947 283L993 303V426Q993 439 985 447Q977 455 965 455Z", "M1213 456Q1169 456 1135 436Q1100 416 1081 381Q1061 347 1061 303Q1061 259 1080 224Q1100 189 1133 169Q1167 150 1211 150Q1243 150 1270 162Q1297 175 1319 200Q1327 208 1324 218Q1322 227 1312 234Q1305 240 1295 238Q1286 236 1278 228Q1251 200 1211 200Q1183 200 1161 212Q1139 225 1127 249Q1115 272 1115 303Q1115 333 1128 356Q1140 379 1162 393Q1184 407 1213 407Q1233 407 1247 402Q1262 397 1274 387Q1283 380 1292 379Q1302 378 1309 384Q1318 392 1319 402Q1321 411 1313 419Q1273 456 1213 456Z", "M1461 344 1427 306 1597 155Q1605 147 1615 148Q1625 148 1632 156Q1640 165 1640 175Q1639 185 1631 192ZM1435 454Q1423 454 1416 447Q1408 439 1408 427V50Q1408 38 1416 30Q1423 23 1435 23Q1447 23 1455 30Q1462 38 1462 50V427Q1462 439 1455 447Q1447 454 1435 454ZM1632 451Q1624 458 1613 458Q1602 457 1595 448L1483 309L1521 273L1636 414Q1643 423 1643 433Q1642 444 1632 451Z"];
/** Where the whole word ends. */
export const WORD_END = 1643;

const cloud = ([c, x, y, r, o], i, id) => `<radialGradient id="${id}${i}" gradientUnits="userSpaceOnUse" cx="${x * 5.12}" cy="${y * 5.12}" r="${r * 5.12}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset=".45" stop-color="${c}" stop-opacity="${o / 2}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
/** The icon as an SVG. round: its corners cut (phones cut their own). small: everything drawn in towards the middle, for icons a phone may crop to a circle. */
export function icon({ round = 0, small = 1, grain = true, id = "k" } = {}) {
  const g = GROUND.clouds;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${g.map((c, i) => cloud(c, i, id)).join("")}<clipPath id="${id}c"><rect width="512" height="512" rx="${round}"/></clipPath><filter id="${id}s" x="-30%" y="-20%" width="160%" height="150%"><feDropShadow dx="0" dy="6" stdDeviation="12" flood-color="#0a0626" flood-opacity=".45"/></filter>${grain ? `<filter id="${id}n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>` : ""}</defs><g clip-path="url(#${id}c)"><rect width="512" height="512" fill="${GROUND.base}"/>${g.map((_, i) => `<rect width="512" height="512" fill="url(#${id}${i})"/>`).join("")}${grain ? `<rect width="512" height="512" filter="url(#${id}n)" opacity=".26" style="mix-blend-mode:overlay"/>` : ""}<g transform="translate(256 256) scale(${small}) translate(-256 -256)" fill="none"><g stroke-width="${TRACK + 0.7}">${lift(-200, 700).map((d, i) => `<path d="${d}" stroke="${TRACKS[i]}"/>`).join("")}</g><path d="${TEE.d}" stroke="#fff" stroke-width="${TEE.width}" stroke-linecap="round" filter="url(#${id}s)"/></g></g></svg>`;
}

/** The startup screen: the t, then the tracks fly through it and the word follows. Styled and timed in index.html. */
export const splash = () =>
  `<div id="splash" aria-hidden="true"><svg viewBox="0 0 512 512" fill="none"><clipPath id="s-c"><rect x="98" y="158" width="230" height="124" rx="26"/></clipPath><g clip-path="url(#s-c)" stroke-width="${TRACK + 0.7}">${bar().map((d, i) => `<path d="${d}" stroke="${TRACKS[i]}"/>`).join("")}</g><g class="s-fly" stroke-width="${TRACK + 0.7}">${lift(-3200, 3600).map((d, i) => `<path pathLength="1" d="${d}" stroke="${TRACKS[i]}"/>`).join("")}</g><path d="${TEE.d}" stroke="#fff" stroke-width="${TEE.width}" stroke-linecap="round"/><g class="s-word" fill="#fff" stroke="#fff" stroke-width="19" stroke-linejoin="round">${RACK.map((d) => `<path d="${d}"/>`).join("")}</g></svg></div>`;

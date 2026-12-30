// Track's mark: the six tracks, coming in level like a train and lifting off like a plane. One drawing for
// the icon, the startup screen, pictures and the app. The icon is a 512 by 512 box.

export const TRACKS = ["#2f5dff", "#4fc3ff", "#3fdca4", "#ffd23f", "#ff8a35", "#ff4d6d"];
/** One track's width in the icon, and a hair over so no line shows between them. */
const TRACK = 190 / 6;
export const STROKE = TRACK + 0.8;
/** What the mark stands on: deep violet, a light violet cloud over its shoulder, magenta low on the right, blue low on the left. */
export const GROUND = { base: "#150c3f", clouds: [["#6b39ff", 8, 8, 70, 0.95], ["#c22b86", 102, 78, 64, 0.9], ["#2440e0", 0, 98, 64, 0.95], ["#1a0f52", 78, 12, 51, 0.9]] }; // colour, x, y, reach (% of the box), strength
const n = (v) => Math.round(v * 10) / 10;
/**
 * The six tracks as paths: level at y from `from` to `turn`, round a bend of `bend`, then up at 52 degrees for `far`.
 * As they are, the icon's.
 */
export const lift = ({ from = -20, y = 330, turn = 230, bend = 210, far = 420, track = TRACK } = {}) =>
  TRACKS.map((_, i) => {
    const d = (i - 2.5) * track;
    const r = bend + d;
    const q = (52 * Math.PI) / 180;
    return `M${from} ${n(y + d)}H${turn}A${n(r)} ${n(r)} 0 0 0 ${n(turn + r * Math.sin(q))} ${n(y - bend + r * Math.cos(q))}l${n(far * Math.cos(q))} ${n(-far * Math.sin(q))}`;
  });
/** "track" in Comfortaa (SIL OFL 1.1), as outlines so it's there before any font is: a box WORD_W by 800, drawn with a stroke of 34. */
export const WORD = ["M289 790Q239 790 199 764Q159 739 136 695Q113 651 113 596V119Q113 97 127 83Q141 69 163 69Q185 69 199 83Q213 97 213 119V596Q213 636 235 663Q257 690 289 690H323Q341 690 354 704Q366 718 366 740Q366 762 350 776Q333 790 307 790ZM67 349Q46 349 33 337Q20 325 20 307Q20 287 33 275Q46 263 67 263H298Q319 263 332 275Q345 287 345 307Q345 325 332 337Q319 349 298 349Z", "M518 448Q518 388 548 340Q577 293 627 265Q677 237 737 237Q797 237 826 256Q856 276 849 303Q846 317 838 324Q829 332 818 334Q807 336 794 333Q730 320 679 331Q628 342 598 372Q569 402 569 448ZM519 790Q495 790 482 778Q469 765 469 740V293Q469 269 482 256Q495 243 519 243Q544 243 556 256Q569 268 569 293V740Q569 764 556 777Q544 790 519 790Z", "M1161 794Q1088 794 1030 758Q972 721 939 659Q905 596 905 517Q905 438 942 375Q978 312 1040 276Q1103 239 1181 239Q1259 239 1321 276Q1383 312 1420 375Q1456 438 1456 517H1417Q1417 596 1383 658Q1350 721 1292 757Q1234 794 1161 794ZM1181 704Q1232 704 1272 680Q1312 655 1335 612Q1358 570 1358 517Q1358 463 1335 420Q1312 378 1272 354Q1232 329 1181 329Q1131 329 1090 354Q1050 378 1026 420Q1003 463 1003 517Q1003 570 1026 612Q1050 655 1090 680Q1131 704 1181 704ZM1405 791Q1383 791 1368 776Q1354 762 1354 740V587L1373 481L1456 517V740Q1456 762 1442 776Q1427 791 1405 791Z", "M1834 794Q1754 794 1692 758Q1629 721 1594 658Q1558 596 1558 517Q1558 436 1593 373Q1628 310 1689 274Q1750 239 1829 239Q1888 239 1937 262Q1986 284 2025 329Q2039 345 2035 362Q2031 379 2013 392Q1999 402 1982 398Q1965 395 1951 381Q1902 329 1829 329Q1778 329 1739 352Q1700 376 1678 418Q1656 460 1656 517Q1656 571 1678 613Q1701 655 1741 680Q1781 704 1834 704Q1869 704 1896 696Q1922 687 1944 669Q1960 656 1977 654Q1994 653 2007 664Q2024 678 2026 696Q2028 713 2014 727Q1942 794 1834 794Z", "M2261 590 2199 522 2506 248Q2521 234 2540 235Q2558 236 2571 251Q2585 266 2584 284Q2583 302 2568 316ZM2214 790Q2192 790 2178 776Q2165 763 2165 741V58Q2165 36 2178 22Q2192 9 2214 9Q2236 9 2250 22Q2263 36 2263 58V741Q2263 763 2250 776Q2236 790 2214 790ZM2571 785Q2555 798 2536 796Q2516 795 2503 779L2300 528L2370 462L2578 718Q2591 734 2590 752Q2588 771 2571 785Z"];
export const WORD_W = 2604;
/** The name's own colour: first sun, gold into rose. */
export const DAWN = ["#ffe594", "#ffb765", "#ff86a4"];
export const word = (id = "dawn") => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="200" x2="${WORD_W}" y2="700">${DAWN.map((c, i) => `<stop offset="${i / 2}" stop-color="${c}"/>`).join("")}</linearGradient><g fill="url(#${id})" stroke="url(#${id})" stroke-width="34" stroke-linejoin="round">${WORD.map((d) => `<path d="${d}"/>`).join("")}</g>`;

const cloud = ([c, x, y, r, o], i, id) => `<radialGradient id="${id}${i}" gradientUnits="userSpaceOnUse" cx="${x * 5.12}" cy="${y * 5.12}" r="${r * 5.12}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset=".45" stop-color="${c}" stop-opacity="${o / 2}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
/** The icon as an SVG. round: its corners cut (phones cut their own). */
export function icon({ round = 0, grain = true, id = "k" } = {}) {
  const g = GROUND.clouds;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${g.map((c, i) => cloud(c, i, id)).join("")}<clipPath id="${id}c"><rect width="512" height="512" rx="${round}"/></clipPath>${grain ? `<filter id="${id}n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>` : ""}</defs><g clip-path="url(#${id}c)"><rect width="512" height="512" fill="${GROUND.base}"/>${g.map((_, i) => `<rect width="512" height="512" fill="url(#${id}${i})"/>`).join("")}${grain ? `<rect width="512" height="512" filter="url(#${id}n)" opacity=".26" style="mix-blend-mode:overlay"/>` : ""}<g fill="none" stroke-width="${STROKE}">${lift().map((d, i) => `<path d="${d}" stroke="${TRACKS[i]}"/>`).join("")}</g></g></svg>`;
}

/**
 * The startup screen: the tracks sweep in from the left under the name; then they sweep across the whole
 * screen the same way, and what they've passed is the app. Styled and timed in index.html.
 */
export const splash = () =>
  `<div id="splash" aria-hidden="true"><i class="s-ground"><svg viewBox="0 0 ${WORD_W} 800" fill="none"><g class="s-word">${word()}</g><g class="s-fly" stroke-width="62">${lift({ from: -3400, y: 1240, turn: 2350, bend: 900, far: 4000, track: 60 }).map((d, i) => `<path pathLength="1" d="${d}" stroke="${TRACKS[i]}"/>`).join("")}</g></svg></i><i class="s-edge"></i></div>`;

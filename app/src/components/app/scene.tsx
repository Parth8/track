import * as React from "react";
import { prefersReducedMotion } from "~/util.js";
import { cn } from "@/lib/utils";
import { lightAt } from "./sky";

/**
 * Where a screen is: a small moving landscape, drawn in Track's colours. Hills with a train on the
 * six tracks for Today (under the sky of the hour), the coast for Trips, a winding road for
 * Journeys, the city for Search, the mountains for You. Decoration only: it never stands for live
 * data. Every colour is a --sc-* token (scene.css); it stops when out of sight, and is a still
 * picture for anyone who asks for less motion.
 */
export type Place = "hills" | "coast" | "road" | "city" | "peaks";

/* A tab's title stands between a scene's two halves: in front of the sky, behind the land. */
const Part = React.createContext<"all" | "sky" | "land">("all");
const Far = ({ children }: { children: React.ReactNode }) => (React.useContext(Part) === "land" ? null : children);
const Near = ({ children }: { children: React.ReactNode }) => (React.useContext(Part) === "sky" ? null : children);

const BANDS = [1, 2, 3, 4, 5, 6].map((n) => `var(--band-${n})`);
const still = () => prefersReducedMotion();

/** Something that travels along a path, in parts that each follow its bends (the coaches of a train). */
function Along({ d, dur, parts, start = 0, rest = 0.12, at }: { d: string; dur: number; parts: React.ReactNode[]; start?: number; rest?: number; at: [number, number] }) {
  if (still()) return <g transform={`translate(${at[0]} ${at[1]})`}>{parts.map((p, i) => <g key={i} transform={`translate(${-i * 31} 0)`}>{p}</g>)}</g>;
  return parts.map((p, i) => (
    <g key={i}>
      {p}
      <animateMotion path={d} dur={`${dur}s`} begin={`${i * 0.62 - start}s`} repeatCount="indefinite" rotate="auto" calcMode="linear" keyPoints="0;1;1" keyTimes={`0;${1 - rest};1`} />
    </g>
  ));
}
const Coach = ({ front }: { front?: boolean }) => (
  <g transform="translate(-14 -15)">
    <path d={front ? "M0 3a3 3 0 0 1 3-3h14c7 0 11 6 11 12v1H0z" : "M0 3a3 3 0 0 1 3-3h22a3 3 0 0 1 3 3v10H0z"} fill="var(--sc-train)" />
    <path d={front ? "M4 4h5v4H4zM12 4h4v4h-4zM19 4h1c2 0 3 2 4 4h-5z" : "M4 4h5v4H4zM11.5 4h5v4h-5zM19 4h5v4h-5z"} fill="var(--sc-glass)" />
    <path d="M0 10h28" stroke="var(--band-5)" strokeWidth="1.6" />
  </g>
);
const TRAIN = [<Coach front key="f" />, <Coach key="1" />, <Coach key="2" />, <Coach key="3" />, <Coach key="4" />];

/** The six tracks side by side along one path. */
const Tracks = ({ d, w = 2.4 }: { d: string; w?: number }) => BANDS.map((c, i) => <path key={i} d={d} transform={`translate(0 ${i * w})`} fill="none" stroke={c} strokeWidth={w + 0.3} />);
const Hill = ({ d, n, layer }: { d: string; n: number; layer: number }) => <path d={d} fill={`var(--sc-${n})`} className="sc-rise" style={{ "--i": layer } as React.CSSProperties} />;
const Cloud = ({ x, y, s = 1, t }: { x: number; y: number; s?: number; t: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><path className="sc-drift" style={{ animationDuration: `${t}s` }} d="M12 26a11 11 0 0 1 2-21.8A16 16 0 0 1 43 9a9.5 9.5 0 0 1 12 9 8 8 0 0 1-5 8z" fill="var(--sc-cloud)" /></g>
);
const PLANE = "M21 0c0 1.3-1.6 2-3.4 2h-5.2L7.2 9.6H4.6L7 2H2.5L.8 4.2H-1L.2 0-1-4.2H.8L2.5-2H7L4.6-9.6h2.6L12.4-2h5.2C19.4-2 21-1.3 21 0z";
const Plane = ({ d, dur, start, id }: { d: string; dur: number; start: number; id: string }) =>
  still() ? null : (
    <g>
      <g transform="scale(.8)"><linearGradient id={id}><stop offset="0" stopColor="var(--sc-cloud)" stopOpacity="0" /><stop offset="1" stopColor="var(--sc-cloud)" /></linearGradient><rect x="-128" y="-1.2" width="126" height="2.4" rx="1.2" fill={`url(#${id})`} /><path d={PLANE} fill="var(--sc-train)" /></g>
      <animateMotion path={d} dur={`${dur}s`} begin={`-${start}s`} repeatCount="indefinite" rotate="auto" />
    </g>
  );
const Tree = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => <path transform={`translate(${x} ${y}) scale(${s})`} d="M-1 0v-6c-6 0-7-9-3-13 0-6 8-6 8 0 4 4 3 13-3 13v6z" fill="var(--sc-tree)" />;

function Hills({ hour }: { hour: number }) {
  const d = "M-60 128C150 128 250 92 430 92S640 124 790 116 1050 78 1270 96";
  const night = hour < 6 || hour >= 19;
  const f = night ? ((hour + 5) % 24) / 11 : (hour - 6) / 13; // low, high, low again, across the screen
  return (
    <>
      <Far>
      <g className="sc-rise" style={{ "--i": 0 } as React.CSSProperties}>
        <g transform={`translate(${650 + f * 105} ${72 - Math.sin(f * Math.PI) * 46})`}>
          <circle r="34" fill="var(--sc-sun)" opacity=".28" className="sc-breathe" />
          {night ? <path d="M8-19A20 20 0 1 0 19 8 16 16 0 0 1 8-19z" fill="var(--sc-sun)" /> : <circle r="19" fill="var(--sc-sun)" />}
        </g>
      </g>
      <Cloud x={590} y={8} s={0.8} t={46} /><Cloud x={690} y={34} s={0.7} t={58} /><Cloud x={150} y={24} t={52} /><Cloud x={980} y={20} s={1.2} t={64} />
      </Far><Near>
      <Hill n={1} layer={1} d="M0 110C120 60 240 66 340 92S520 58 620 74 780 104 880 78 1090 52 1200 84V200H0z" />
      <Hill n={2} layer={2} d="M0 122C130 104 250 84 400 100S640 138 780 120 1040 84 1200 104V200H0z" />
      <g className="sc-rise" style={{ "--i": 2.5 } as React.CSSProperties}><Tracks d={d} /><Along d={d} dur={30} start={9.5} at={[640, 119]} parts={TRAIN} /></g>
      <Plane id="pl-h" d="M-160 64C300 52 760 34 1360-20" dur={41} start={13} />
      <Hill n={3} layer={3} d="M0 152C160 122 300 134 440 146S700 158 830 142 1080 126 1200 142V200H0z" />
      <g className="sc-rise" style={{ "--i": 3 } as React.CSSProperties}><Tree x={452} y={150} /><Tree x={468} y={152} s={0.7} /><Tree x={745} y={156} s={1.1} /><Tree x={762} y={154} s={0.75} /><Tree x={250} y={136} /><Tree x={980} y={136} /></g>
      </Near>
    </>
  );
}
function Coast() {
  const d = "M-60 104H1270";
  return (
    <>
      <Far>
      <g className="sc-rise" style={{ "--i": 0 } as React.CSSProperties}><circle cx="690" cy="96" r="58" fill="var(--sc-sun)" opacity=".25" className="sc-breathe" /><circle cx="690" cy="96" r="38" fill="var(--sc-sun)" /></g>
      <Cloud x={560} y={20} s={0.8} t={50} /><Cloud x={860} y={16} t={62} /><Cloud x={240} y={22} s={1.2} t={56} />
      </Far><Near>
      <Hill n={1} layer={1} d="M0 112C70 70 150 62 230 84S360 112 420 114H0zM850 114C930 84 1010 60 1090 74S1190 100 1200 104V114z" />
      <path d="M0 112H1200V200H0z" fill="var(--sc-2)" />
      <path d="M660 118h60M668 126h44M654 134h72M672 142h36" stroke="var(--sc-sun)" strokeWidth="3" strokeLinecap="round" opacity=".7" className="sc-glint" />
      <g className="sc-rise" style={{ "--i": 2 } as React.CSSProperties}>
        <path d={Array.from({ length: 16 }, (_, i) => `M${i * 80 - 6} 112h12v44h-12zM${i * 80 + 6} 134a34 24 0 0 1 68 0v-18h-68z`).join("")} fill="var(--sc-pier)" />
        <Tracks d={d} w={2} /><Along d="M-60 104H1270" dur={27} start={8.5} at={[600, 104]} parts={TRAIN} />
      </g>
      <g transform="translate(520 152)"><g className="sc-bob"><path d="M-16 0h32l-6 8h-20z" fill="var(--band-6)" /><path d="M0-2v-26l15 24zM-3-2v-20l-11 18z" fill="var(--sc-cloud)" /></g></g>
      <path className="sc-wave" d="M-60 158q15-7 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0V210H-60z" fill="var(--sc-3)" />
      </Near>
    </>
  );
}
const Pin = ({ x, y, c, i }: { x: number; y: number; c: string; i: number }) => <g transform={`translate(${x} ${y})`}><g className="sc-drop" style={{ "--i": i } as React.CSSProperties}><path d="M0 0c-9-10-12-15-12-20a12 12 0 0 1 24 0c0 5-3 10-12 20z" fill={c} /><circle cy="-20" r="4.5" fill="#fff" /></g></g>;
function Road() {
  const d = "M330 170C400 150 520 158 540 140S440 118 500 108 700 124 720 108 640 92 690 84 800 88 850 78";
  return (
    <>
      <Far>
      <Cloud x={500} y={30} s={0.7} t={48} /><Cloud x={880} y={20} t={60} /><Cloud x={230} y={18} t={54} />
      </Far><Near>
      <g transform="translate(724 40) scale(.82)"><g className="sc-float">
        {BANDS.map((c, i) => <path key={i} d="M0-34C-24-34-30-4-7 14H7C30-4 24-34 0-34z" fill={c} transform={`scale(${1 - i * 0.18} 1)`} />)}
        <path d="M-6 15l2 7M6 15l-2 7" stroke="var(--sc-tree)" strokeWidth="1.2" /><path d="M-5 22H5l-1 7h-8z" fill="var(--sc-pier)" />
      </g></g>
      <Hill n={1} layer={1} d="M0 98C120 70 260 78 360 92S560 74 680 82 860 98 960 78 1120 68 1200 86V200H0z" />
      <Hill n={2} layer={2} d="M0 120C140 92 260 96 380 108S600 88 740 84 960 100 1200 92V200H0z" />
      <g className="sc-rise" style={{ "--i": 2.5 } as React.CSSProperties}>
        <path d={d} fill="none" stroke="var(--sc-cloud)" strokeWidth="11" strokeLinecap="round" /><path d={d} fill="none" stroke="var(--journey)" strokeWidth="2.4" strokeDasharray="7 7" strokeLinecap="round" className="sc-dash" />
        {still() ? null : <g><g transform="translate(-12 -13)"><path d="M1 8c0-3 2-4 5-4l3-4h9l4 4c3 0 4 2 4 4v3H1z" fill="var(--band-6)" /><path d="M10 1.6h3.5V4H8zM15 1.6h2.5L20 4h-5z" fill="var(--sc-glass)" /><circle cx="7" cy="11" r="2.8" fill="var(--sc-tree)" /><circle cx="20" cy="11" r="2.8" fill="var(--sc-tree)" /></g><animateMotion path={d} dur="17s" repeatCount="indefinite" calcMode="linear" keyPoints="0;1;1;0;0" keyTimes="0;.42;.5;.92;1" /></g>}
      </g>
      <Pin x={540} y={138} c="var(--band-5)" i={0} /><Pin x={500} y={106} c="var(--band-2)" i={1} /><Pin x={720} y={106} c="var(--band-1)" i={2} />
      <Hill n={3} layer={3} d="M0 160C160 138 320 170 470 162S740 142 860 150 1090 160 1200 146V200H0z" />
      <g className="sc-rise" style={{ "--i": 3 } as React.CSSProperties}><Tree x={600} y={160} /><Tree x={616} y={162} s={0.7} /><Tree x={764} y={150} s={1.2} /><Tree x={440} y={166} s={0.9} /><Tree x={240} y={158} /><Tree x={1010} y={158} /></g>
      </Near>
    </>
  );
}
const blocks = (list: [number, number, number][]) => list.map(([x, w, h]) => `M${x} 200V${200 - h}h${w}V200z`).join("");
const FAR: [number, number, number][] = Array.from({ length: 34 }, (_, i) => [i * 36, 30, 78 + ((i * 47) % 52)]);
const NEAR: [number, number, number][] = Array.from({ length: 26 }, (_, i) => [i * 47, 40, 44 + ((i * 31) % 44)]);
function City() {
  return (
    <>
      <Far>
      <Cloud x={600} y={16} t={48} /><Cloud x={420} y={36} s={0.7} t={58} /><Cloud x={930} y={18} t={62} /><Cloud x={200} y={20} t={52} />
      </Far><Near>
      <path d={blocks(FAR)} fill="var(--sc-1)" className="sc-rise" style={{ "--i": 1 } as React.CSSProperties} />
      <Plane id="pl-c" d="M200 176C480 170 700 120 1300-40" dur={15} start={3} /><Plane id="pl-d" d="M1300 6C900 30 500 44-160 60" dur={37} start={16} />
      <g className="sc-rise" style={{ "--i": 2 } as React.CSSProperties}>
        <path d={blocks(NEAR)} fill="var(--sc-2)" />
        {NEAR.flatMap(([x, , h], i) => [0, 1, 2, 3].filter((k) => (i * 7 + k * 5) % 3 && 14 + k * 13 < h - 16).map((k) => <path key={`${i}${k}`} d={`M${x + 8} ${200 - h + 9 + k * 13}h7v5h-7zM${x + 23} ${200 - h + 9 + k * 13}h7v5h-7z`} fill="var(--sc-sun)" className={(i + k) % 4 ? undefined : "sc-blink"} style={{ animationDelay: `${(i % 5) * 0.9}s` }} />))}
      </g>
      <g className="sc-rise" style={{ "--i": 3 } as React.CSSProperties}>
        <g transform="translate(724 62)"><path className="sc-beam" d="M0 0L-150-26V20z" fill="var(--sc-sun)" opacity=".22" /><path d="M-6 4h12l5 110H-11z" fill="var(--sc-pier)" /><path d="M-17-10h34l-5 16h-24z" fill="var(--sc-glass)" /><path d="M-19-13h38v4h-38z" fill="var(--sc-pier)" /><path d="M0-13v-13" stroke="var(--sc-pier)" strokeWidth="2" /><circle cy="-27" r="3" fill="var(--band-6)" className="sc-blink" /></g>
        <Tracks d="M-60 156H1270" w={2} /><Along d="M1270 156H-60" dur={24} start={7} at={[560, 156]} parts={TRAIN.map((c, i) => <g key={i} transform="scale(1 -1)">{c}</g>)} />
      </g>
      <Hill n={3} layer={3} d="M0 168H1200V200H0z" />
      </Near>
    </>
  );
}
function Peaks() {
  const [cx, cy] = [672, 152];
  return (
    <>
      <Far>
      <g fill="var(--sc-star)">{Array.from({ length: 30 }, (_, i) => <circle key={i} cx={(i * 211) % 1200} cy={(i * 37) % 76} r={i % 4 ? 1.3 : 2.2} className="sc-blink" style={{ animationDelay: `${(i % 7) * 0.6}s` }} />)}</g>
      </Far><Near>
      <g className="sc-rise" style={{ "--i": 0 } as React.CSSProperties}><path d="M0 130L110 62l70 44L300 84l110 28 90-30 96 32 120-90 98 78 84-46 110 66 92-54 100 56V200H0z" fill="var(--sc-1)" /></g>
      <g fill="none" strokeWidth="7.5">{BANDS.map((c, i) => { const r = 142 - i * 7.2; return <path key={i} d={`M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}`} stroke={c} pathLength={1} className="sc-lay" style={{ "--i": i } as React.CSSProperties} />; })}</g>
      <g className="sc-rise" style={{ "--i": 2 } as React.CSSProperties}><path d="M0 146l120-66 90 50 120-32 130 48 80-44 92 52 118-90 110 82 90-44 100 50 150-66V200H0z" fill="var(--sc-2)" /><path d="M750 64l-24 18 11-2 11 9 10-9 12 8 6-6z" fill="var(--sc-cloud)" /></g>
      <Cloud x={420} y={92} s={0.9} t={44} /><Cloud x={800} y={84} s={1.1} t={56} />
      <Plane id="pl-p" d="M-160 70C300 80 700 40 1360 0" dur={34} start={12} />
      <Hill n={3} layer={3} d="M0 164C180 142 340 154 500 160S800 146 940 152 1120 162 1200 152V200H0z" />
      <g className="sc-rise" style={{ "--i": 3 } as React.CSSProperties}>{[430, 446, 470, 706, 730, 748, 770, 300, 900, 924].map((x, i) => <path key={x} transform={`translate(${x} ${163 - (i % 3) * 3}) scale(${1 - (i % 3) * 0.15})`} d="M0-26l9 15H5l7 11H-12l7-11h-4z" fill="var(--sc-tree)" />)}</g>
      </Near>
    </>
  );
}

const DRAW = { hills: Hills, coast: Coast, road: Road, city: City, peaks: Peaks };

/** The landscape alone, filling whatever it's put in: the top of a screen, or a card. */
export function Scene({ of, part = "all", className }: { of: Place; part?: "all" | "sky" | "land"; className?: string }) {
  const svg = React.useRef<SVGSVGElement>(null);
  const now = new Date();
  const Draw = DRAW[of];
  React.useEffect(() => watchOut(svg.current!), []);
  return (
    <div aria-hidden data-scene={of} data-light={of === "hills" ? lightAt(+now) : undefined} className={cn("scene pointer-events-none overflow-hidden", part === "land" && "bg-none!", className)}>
      <svg ref={svg} viewBox="0 0 1200 180" preserveAspectRatio="xMidYMax slice" className="absolute bottom-0 left-1/2 overflow-visible scene-land"><Part value={part}><Draw hour={now.getHours() + now.getMinutes() / 60} /></Part></svg>
    </div>
  );
}

/** A screen's colour, all the way down, with the six tracks passing through it. */
export const Wash = ({ of }: { of: Place }) => (
    <div aria-hidden data-scene={of} className="scene-wash pointer-events-none fixed inset-0 -z-20">
      <svg viewBox="0 0 390 420" preserveAspectRatio="xMidYMax slice" className="absolute inset-x-0 bottom-0 h-[55%] w-full overflow-visible"><g className="sc-sway"><Tracks w={13} d="M-60 330C60 330 120 250 200 180S330 60 470 60" /></g></svg>
    </div>
);
const TOP = "scene-top absolute right-0 left-0 top-0 lg:-left-24 h-[calc(12.5rem+max(1.25rem,env(safe-area-inset-top))+var(--island,0px))]";
/** Behind a whole tab: its landscape at the top, over its colour. The page's title goes between sky and land (screen.tsx). */
export const Backdrop = ({ of }: { of: Place }) => (
  <>
    <Wash of={of} />
    <Scene of={of} part="sky" className={cn(TOP, "-z-10")} />
    <Scene of={of} part="land" className={cn(TOP, "-z-[5]")} />
  </>
);
/** Each journey keeps a colour of its own, whichever list it's in. */
const HUES = ["hue-journey", "hue-you", "hue-sun", "hue-aurora", "hue-dusk", "hue-flight", "hue-train", "hue-ask"];
export const hueOf = (id: string) => HUES[[...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];
/** The six tracks sweeping across a card, from its corner. */
export const Ribbon = ({ className }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 390 420" preserveAspectRatio="xMidYMid slice" className={cn("pointer-events-none absolute overflow-visible", className)}><g className="sc-sway"><Tracks w={13} d="M-20 560C70 480 120 260 200 180S330 60 470 60" /></g></svg>
);

/** Where a tab ends: the ground of its world, a train going home across it. */
export const Ground = ({ of }: { of: Place }) => (
  <div aria-hidden data-scene={of} className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-56 lg:-left-24 overflow-hidden [mask-image:linear-gradient(transparent,#000_30%)]">
    <Land />
  </div>
);
function Land() {
  const svg = React.useRef<SVGSVGElement>(null);
  React.useEffect(() => watchOut(svg.current!), []);
  const d = "M1270 96C1050 74 900 124 720 112S420 74 240 92 40 112-60 100";
  return (
    <svg ref={svg} viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice" className="scene absolute bottom-0 left-1/2 aspect-[1200/220] w-[max(100%,1200px)] max-w-none -translate-x-1/2 bg-none!">
      <path d="M0 80C140 30 280 40 420 74S680 104 820 60 1080 40 1200 72V220H0z" fill="var(--sc-1)" opacity=".7" />
      <path d="M0 110C160 70 300 90 440 104S700 122 860 92 1080 82 1200 104V220H0z" fill="var(--sc-2)" />
      <Tracks d={d} /><Along d={d} dur={29} start={11} at={[640, 104]} parts={TRAIN.map((c, i) => <g key={i} transform="scale(1 -1)">{c}</g>)} />
      <path d="M0 160C180 126 320 140 480 152S760 160 900 144 1090 136 1200 152V220H0z" fill="var(--sc-3)" />
      <Tree x={430} y={156} s={1.2} /><Tree x={450} y={158} s={0.8} /><Tree x={735} y={164} s={1.3} /><Tree x={760} y={162} /><Tree x={300} y={146} /><Tree x={940} y={146} s={1.2} />
    </svg>
  );
}
/** Stops a drawing while it's out of sight. */
function watchOut(el: SVGSVGElement) {
  let near = false;
  const look = () => {
    const { covered, resting } = document.documentElement.dataset;
    const on = near && covered == null && resting == null;
    el.toggleAttribute("data-away", !on);
    clearInterval(turn);
    if (on && el.querySelector("animateMotion")) turn = setInterval(step, 50);
  };
  // The little trains and planes are moved on 20 times a second, not at every frame: a page left open
  // otherwise repaints itself all day
  let turn: ReturnType<typeof setInterval> | undefined;
  const step = () => document.hidden || el.setCurrentTime(el.getCurrentTime() + 0.05);
  el.pauseAnimations();
  const eye = new IntersectionObserver(([e]) => ((near = e.isIntersecting), look()));
  eye.observe(el);
  document.addEventListener("covered", look);
  return () => (clearInterval(turn), eye.disconnect(), document.removeEventListener("covered", look));
}

// A made-up world for the browser run: this site's built files (dist/), made-up trips saved on the
// phone, and Track's API answered from fixtures. No request leaves this computer.

import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(process.env.NODE_PATH ? `${process.env.NODE_PATH}/` : import.meta.url);
export const { chromium } = require("playwright");
const DIST = process.env.TRACK_DIST || new URL("../dist/", import.meta.url).pathname;
const fixture = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8"));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json" };

export function serve() {
  const s = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (path === "/index.html") return void res.writeHead(307, { Location: "/" }).end(); // as Cloudflare serves it
    const file = join(DIST, path.endsWith("/") ? `${path}index.html` : path);
    try {
      const body = readFileSync(file);
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404, { "Content-Type": "text/html" }).end(readFileSync(join(DIST, "404.html")));
    }
  });
  return new Promise((ok) => s.listen(0, "127.0.0.1", () => ok({ url: `http://localhost:${s.address().port}/`, close: () => s.close() })));
}

const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Three flights around now: one to come (901), one in the air (902), one that has landed (903). */
export function flightWorld(now = Date.now()) {
  const iso = (min) => new Date(now + min * 60000).toISOString();
  const day = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(now));
  const airport = (code, city, lat, lon, icao) => ({ code, icao, name: city, city, tz: "Asia/Kolkata", lat, lon, sched: null, revised: null, predicted: null, runway: null, terminal: "1", gate: null, checkIn: null, belt: null, actual: null });
  const base = (no, depMin, arrMin) => ({
    kind: "flight",
    number: no,
    date: day,
    airline: { name: "IndiGo", iata: "6E" },
    callsign: `IGO${no.replace(/\D/g, "")}`,
    status: { phase: "pre", raw: "Expected", source: "aerodatabox", reported: true, lastUpdated: iso(-2), checkedAt: iso(-2), windowMin: 30 },
    departure: { ...airport("DEL", "Delhi", 28.56, 77.1, "VIDP"), sched: iso(depMin), gate: "42B" },
    arrival: { ...airport("BLR", "Bengaluru", 13.2, 77.7, "VOBL"), sched: iso(arrMin), liveEta: null },
    distanceKm: 1709,
    aircraft: { model: "Airbus A321 NEO", code: "A21N", maker: "Airbus", reg: "VT-IUA", hex: "801234" },
    position: null,
    legs: 1,
    history: [
      { date: addDays(day, -1), depDelay: 4, arrDelay: 2, type: "A21N" },
      { date: addDays(day, -2), depDelay: 38, arrDelay: 31, type: "A21N" },
      { date: addDays(day, -3), cancelled: true, type: "A21N" },
      { date: addDays(day, -4), depDelay: -6, arrDelay: -9, type: "A320" },
      { date: addDays(day, -5), depDelay: 12, arrDelay: 6, type: "A21N" },
      { date: addDays(day, -6), depDelay: 0, arrDelay: -3, type: "A21N" },
    ],
  });
  // A flown path: [lon, lat, feet, km/h, time], climbing out of Delhi
  const track = (fromMin, n) => Array.from({ length: n }, (_, i) => [77.1 - i * 0.05, 28.56 - i * 0.4, Math.min(37000, 4000 + i * 6000), Math.min(840, 300 + i * 90), iso(fromMin + i * 6)]);
  const pre = {
    ...base("6E 901", 150, 315),
    times: { out: { sched: iso(150), est: iso(165) }, off: { sched: iso(165), est: iso(180) }, on: { sched: iso(300) }, in: { sched: iso(315) } },
    departure: { ...base("6E 901", 150, 315).departure, revised: iso(165) },
    inbound: {
      number: "6E 724",
      phase: "air",
      from: { code: "GOI", city: "Goa" },
      to: { code: "DEL", city: "Delhi" },
      liveEta: iso(60),
      progress: 55,
      times: { out: { sched: iso(-90) }, off: { sched: iso(-80) }, on: { sched: iso(55), est: iso(60) }, in: { sched: iso(62), est: iso(66) } },
      prev: { number: "6E 300", phase: "pre", from: { code: "HYD", city: "Hyderabad" }, times: { out: { sched: iso(-200), est: iso(-190) }, in: { sched: iso(-120) } } },
    },
  };
  const air = {
    ...base("6E 902", -70, 95),
    status: { ...base("6E 902", -70, 95).status, phase: "air", raw: "En route" },
    departure: { ...base("6E 902", -70, 95).departure, actual: iso(-62), runway: iso(-55) },
    times: { out: { sched: iso(-70), actual: iso(-62) }, off: { sched: iso(-60), actual: iso(-55) }, on: { sched: iso(85), est: iso(90) }, in: { sched: iso(95), est: iso(98) } },
    position: { lat: 22.1, lon: 77.3, altFt: 37000, speedKmh: 840, trackDeg: 175, source: "live", at: iso(-0.3), ageSec: 20 },
    track: track(-55, 9),
  };
  const landed = {
    ...base("6E 903", -200, -30),
    status: { ...base("6E 903", -200, -30).status, phase: "landed", raw: "Arrived" },
    departure: { ...base("6E 903", -200, -30).departure, actual: iso(-195), runway: iso(-188) },
    arrival: { ...base("6E 903", -200, -30).arrival, actual: iso(-28), belt: "7", gate: "12" },
    times: { out: { sched: iso(-200), actual: iso(-195) }, off: { sched: iso(-190), actual: iso(-188) }, on: { sched: iso(-40), actual: iso(-36) }, in: { sched: iso(-30), actual: iso(-28) } },
    track: track(-188, 12),
  };
  const flights = { 901: pre, 902: air, 903: landed };
  const plane = { reg: "VT-IUA", icaoType: "A21N", maker: "Airbus", model: "Airbus A321neo", variant: "A321-251NX", owner: "IndiGo", hex: "801234", position: { lat: 22.1, lon: 77.3, altFt: 37000, speedKmh: 840 }, flights: [] };
  return { flights, plane, day };
}

export const run = fixture("run-12785-running.json");
const search = fixture("search.json");
/** The API, answered from here. `calls` collects what was asked. */
export async function api(context, { calls = [], trains = run, flights = flightWorld() } = {}) {
  await context.addInitScript(() => sessionStorage.setItem("opened", "1")); // past the startup screen (its own flow looks at it)
  await context.route(/journey-api|openfreemap|plnspttrs/, (r) => {
    const u = new URL(r.request().url());
    const headers = { "Access-Control-Allow-Origin": "*" };
    const name = u.pathname.split("/").pop();
    calls.push(`${r.request().method()} ${u.pathname}${u.search}`);
    const json = (body, status = 200) => r.fulfill({ json: body, status, headers });
    if (name === "train") return json(trains);
    if (name === "flight") {
      const f = flights.flights[(u.searchParams.get("no") || "").slice(-3)];
      return f ? json(f) : json({ error: "not_found" }, 404);
    }
    if (name === "aircraft") return json(flights.plane);
    if (search[name]) return json(search[name]);
    return json({ error: "upstream_unavailable" }, 503);
  });
  return calls;
}

/** Made-up trips and people, saved before the page opens (once). */
export const TRIPS = `(()=>{const iso=m=>new Date(Date.now()+m*6e4).toISOString(),day=m=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date(Date.now()+m*6e4));
const f=(id,no,d,l,a,b,x={})=>({id,kind:"flight",no,name:"IndiGo",startDate:day(d),dep:iso(d),arr:iso(d+l),depTz:"Asia/Kolkata",arrTz:"Asia/Kolkata",from:a,to:b,createdAt:iso(-9e4),...x});
const t=(id,no,name,d,l,a,b,x={})=>({id,kind:"train",no,name,startDate:day(d),dep:iso(d),arr:iso(d+l),from:a,to:b,createdAt:iso(-9e4),...x});
const DEL={code:"DEL",name:"Delhi"},BLR={code:"BLR",name:"Bengaluru"},GOI={code:"GOI",name:"Goa"},KCG={code:"KCG",name:"Kacheguda"},SBC={code:"SBC",name:"KSR Bengaluru City Jn (Bengaluru)"},LHR={code:"LHR",name:"London"};
const all=[f("aaaa1","6E901",150,165,DEL,BLR,{seat:"14C",terminal:"1",gate:"40",changes:[{key:"gate",from:"40",to:"42B",at:iso(-40)}]}),t("bbbb2","12785","Ashokapuram Exp",2900,700,KCG,SBC,{coach:"B2",seat:"33",cls:"3A"}),f("cccc3","6E903",9000,160,BLR,GOI,{for:"Ananya",seat:"2A"}),
f("dddd4","6E903",-1500,165,DEL,BLR,{result:{depActual:iso(-1490),arrActual:iso(-1332),arrDelay:3,travelMin:158}}),t("eeee5","12786","Kacheguda Exp",-2100,690,SBC,KCG,{result:{depActual:iso(-2095)}}),t("gggg7","12785","Ashokapuram Exp",-70000,700,KCG,SBC,{coach:"A1",seat:"12",cls:"2A",result:{depActual:iso(-69990),arrActual:iso(-69270),arrDelay:28,travelMin:720}}),f("hhhh8","6E77",-130000,560,DEL,LHR,{arrTz:"Europe/London",result:{depActual:iso(-129990),arrActual:iso(-129440),arrDelay:-12,travelMin:550}})];
const ST=[["KCG","Kacheguda",17.39,78.5,0],["MBNR","Mahbubnagar",16.74,78.0,105],["KRNT","Kurnool City",15.83,78.04,230],["GTL","Guntakal Jn",15.17,77.37,350],["DMM","Dharmavaram Jn",14.41,77.72,480],["HUP","Hindupur",13.83,77.49,590],["SBC","KSR Bengaluru",12.98,77.57,720]];
const g7=all.find(x=>x.id==="gggg7");g7.result.stations=ST.map(([c,n,,,m],i)=>({c,n,km:Math.round(m*.85),aa:i?iso(-69990+m):null,ad:i<6?iso(-69990+m+4):null,sa:i?iso(-69990+m-i*4):null,sd:i<6?iso(-69990+m+4-i*4):null,d:i*4+4}));
localStorage.setItem("station-geo",JSON.stringify(Object.fromEntries(ST.map(([c,,a,b])=>[c,[a,b]]))));
if(!localStorage.getItem("journeys"))localStorage.setItem("journeys",JSON.stringify(all));localStorage.setItem("myName","Parth");})()`;
/** A made-up journey: a cab, a flight, a stay and a train. */
export const JOURNEY = `;(()=>{const d=(n,h,m=0)=>{const t=new Date();t.setHours(0,0,0,0);return new Date(+t+n*864e5+h*36e5+m*6e4).toISOString()};const z={tz:'Asia/Kolkata',arrTz:'Asia/Kolkata'};
if(!localStorage.getItem('plans'))localStorage.setItem('plans',JSON.stringify([{id:'demo1234',name:'New Year in Goa',createdAt:d(-1,0),legs:[
{id:'l1',mode:'car',line:'Cab',from:{name:'Indiranagar',lat:12.978,lon:77.64},to:{name:'Bengaluru airport',code:'BLR',lat:13.198,lon:77.706},dep:d(5,6),arr:d(5,7,10),...z},
{id:'l2',mode:'flight',no:'6E912',from:{name:'Bengaluru',code:'BLR',lat:13.198,lon:77.706},to:{name:'Goa Mopa',code:'GOX',lat:15.73,lon:73.86},dep:d(5,9),arr:d(5,10,20),...z},
{id:'l3',mode:'stay',line:'',from:{name:'Beach House, Anjuna',lat:15.58,lon:73.74},to:{name:'Beach House, Anjuna',lat:15.58,lon:73.74},dep:d(5,14),arr:d(8,11),...z},
{id:'l4',mode:'train',no:'12134',line:'Mangaluru Exp',from:{name:'Madgaon Jn',code:'MAO',lat:15.27,lon:73.97},to:{name:'Mumbai CSMT',code:'CSMT',lat:18.94,lon:72.83},dep:d(8,21),arr:d(9,8),...z}]}]))})();`;

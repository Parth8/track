import { h, svg, splitLine, isDarkTheme } from "./util.js";
import { icons } from "./icons.js";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
let libPromise = null;

function loadLibrary() {
  if (!libPromise) {
    document.head.append(h("link", { rel: "stylesheet", href: "/vendor/maplibre/maplibre-gl.css" }));
    libPromise = import(/* @vite-ignore */ new URL("/vendor/maplibre/maplibre-gl.mjs", document.baseURI).href).catch((e) => ((libPromise = null), Promise.reject(e))); // asked again next time
  }
  return libPromise;
}

/** Any CSS colour as plain rgba: the map library reads no color-mix(), and drops the whole line over one. */
function plain(css, instead) {
  const x = h("canvas", { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  if (!x || !css) return instead;
  x.fillStyle = instead;
  x.fillStyle = css;
  x.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = x.getImageData(0, 0, 1, 1).data;
  return a ? `rgba(${r},${g},${b},${(a / 255).toFixed(3)})` : instead;
}

function palette() {
  const css = getComputedStyle(document.body);
  const v = (name, instead) => plain(css.getPropertyValue(name).trim(), instead);
  const dark = isDarkTheme();
  return {
    // The palette, like an old printed map: Mercury land and Neutral water by day; ink land and
    // Lunar Green water by night. No blues.
    land: dark ? "#302e2d" : "#eee8dc",
    landAlt: dark ? "#363331" : "#e8e1d2",
    town: dark ? "#403b38" : "#e2d8c2",
    water: dark ? "#3c4d3a" : "#ded3b5",
    label: dark ? "#c9c2b6" : "#675547",
    ink: dark ? "#eee8dc" : "#302e2d",
    halo: dark ? "#302e2d" : "#eee8dc",
    road: dark ? "#4d4743" : "#d8cbb0",
    rail: dark ? "#a57956" : "#a57956",
    border: dark ? "#a57956" : "#a57956",
    done: v("--accent", dark ? "#e3bd90" : "#3c4d3a"),
    ahead: dark ? "#ded3b5" : "#675547",
    deep: v("--ink", dark ? "#eee8dc" : "#302e2d"),
  };
}

/**
 * Recolour the base style to the palette and keep what helps you place yourself: towns and cities,
 * states, rivers and lakes with their names, main roads, and (closer in) railways and stations or
 * airports. Buildings, small roads, shops and road numbers stay off.
 */
function restyle(map, c, mode) {
  const paint = (id, props) => Object.entries(props).forEach(([k, v]) => map.setPaintProperty(id, k, v));
  const words = (id, color = c.label) => paint(id, { "text-color": color, "text-halo-color": c.halo, "text-halo-width": 1.2 });
  let labels = null; // the first label layer: lines go under it
  for (const layer of map.getStyle().layers) {
    const { id, type } = layer;
    const src = layer["source-layer"];
    if (type === "symbol") labels ||= id;
    if (type === "background") paint(id, { "background-color": c.land });
    else if (src === "water") paint(id, { "fill-color": c.water });
    else if (src === "waterway" && type === "line") paint(id, { "line-color": c.water });
    else if (src === "landuse") paint(id, { "fill-color": c.town, "fill-opacity": 0.7 });
    else if ((src === "park" || src === "landcover") && type === "fill") paint(id, { "fill-color": c.landAlt });
    else if (/^highway_(motorway|major)_(subtle|inner)$/.test(id)) paint(id, { "line-color": c.road });
    else if (type === "symbol" && (src === "water_name" || src === "waterway")) words(id);
    else if (/^label_(city|town|village|state|country)/.test(id)) {
      words(id, /city|country/.test(id) ? c.ink : c.label);
      map.setLayoutProperty(id, "text-field", ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]]); // one name each, not two scripts
    }
    else map.setLayoutProperty(id, "visibility", "none");
  }
  const add = (layer) => map.addLayer({ source: "openmaptiles", ...layer }, labels);
  const states = ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]];
  add({ id: "tk-states", type: "line", "source-layer": "boundary", minzoom: 3, filter: states, paint: { "line-color": c.border, "line-opacity": 0.45, "line-width": 1, "line-dasharray": [3, 2] } });
  if (mode === "train") {
    add({ id: "tk-rail", type: "line", "source-layer": "transportation", minzoom: 7, filter: ["all", ["==", ["get", "class"], "rail"], ["!", ["has", "service"]]], paint: { "line-color": c.rail, "line-opacity": 0.7, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.8, 13, 2] } });
  } else {
    // Airports by their code
    map.addLayer({
      id: "tk-airports", type: "symbol", source: "openmaptiles", "source-layer": "aerodrome_label", minzoom: 8, filter: ["has", "iata"],
      layout: { "text-field": ["get", "iata"], "text-font": ["Noto Sans Bold"], "text-size": 11 },
      paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.2 },
    });
  }
}

/**
 * Mount a map. opts: { mode, line: [[lon,lat],...], fraction, position: [lon,lat], trackDeg, live, stops: [{ name, at }] }
 * Returns { update(opts), destroy() }.
 */
export async function mountMap(container, opts) {
  const { Map, Marker, LngLatBounds } = await loadLibrary();
  const c = palette();
  const map = new Map({
    container,
    style: STYLE_URL,
    attributionControl: { compact: true, customAttribution: "OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors" },
    cooperativeGestures: true,
    dragRotate: false,
    pitchWithRotate: false,
    fadeDuration: 150,
  });

  const markerEl =
    opts.mode === "flight"
      ? h("div", { class: "map-plane", "aria-hidden": "true" }, svg(icons.plane))
      : h("div", { class: "map-marker", "aria-hidden": "true" });
  const marker = new Marker({ element: markerEl, rotationAlignment: "map" });
  // A second plane: the one flying in to operate this flight
  const inboundMarker = new Marker({ element: h("div", { class: "map-plane inbound", "aria-hidden": "true" }, svg(icons.plane)), rotationAlignment: "map" });

  const empty = { type: "FeatureCollection", features: [] };
  const lineFeature = (coords) => ({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: {} });

  let ready = false;
  let pending = opts;
  let fitted = false;
  let gone = false;

  function apply(o) {
    if (gone) return; // news for a map that's been taken away
    if (!ready) {
      pending = o;
      return;
    }
    const line = (o.line || []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (line.length < 2) return;
    let done, ahead, split;
    if (o.done && o.ahead) [done, ahead, split] = [o.done, o.ahead, o.position];
    else [done, ahead, split] = splitLine(line, o.fraction ?? 0);
    const pos = o.position || split;
    map.getSource("done").setData(lineFeature(done));
    map.getSource("ahead").setData(lineFeature(ahead));
    map.getSource("ends").setData({
      type: "FeatureCollection",
      features: [line[0], line.at(-1)].map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: p }, properties: {} })),
    });
    map.getSource("stops").setData({
      type: "FeatureCollection",
      features: (o.stops || []).filter((s) => s.at?.every(Number.isFinite)).map((s, i, all) => ({ type: "Feature", geometry: { type: "Point", coordinates: s.at }, properties: { name: s.name || "", end: i === 0 || i === all.length - 1 ? 1 : 0 } })),
    });
    if (o.hideMarker) marker.remove();
    else marker.setLngLat(pos).addTo(map);
    if (o.mode === "flight" && Number.isFinite(o.trackDeg)) marker.setRotation(o.trackDeg);
    const ib = o.inbound;
    map.getSource("inbound").setData(ib?.line?.length > 1 ? lineFeature(ib.line) : empty);
    if (ib?.position) {
      inboundMarker.setLngLat(ib.position).addTo(map);
      if (Number.isFinite(ib.trackDeg)) inboundMarker.setRotation(ib.trackDeg);
    } else inboundMarker.remove();
    if (!fitted) {
      const b = new LngLatBounds(line[0], line[0]);
      line.forEach((p) => b.extend(p));
      if (o.inbound?.position) b.extend(o.inbound.position);
      map.fitBounds(b, { padding: { top: 56, bottom: 40, left: 40, right: 40 }, duration: 0, maxZoom: 9 });
      fitted = true;
    }
  }

  // No style (offline, or the map service is down): say so where the map would be, never a blank
  // box. Once the style is in, an error is about one tile or one layer, and the map stays.
  let styled = false;
  map.on("error", (e) => {
    console.warn("map", e?.error);
    if (styled || gone) return;
    gone = true;
    clearTimeout(slow);
    map.remove();
    container.replaceChildren(h("p", { class: "map-note", text: "The map could not load. Everything else is up to date." }));
  });

  const note = container.parentElement?.querySelector(":scope > .map-note");
  const said = note?.textContent;
  const slow = setTimeout(() => {
    if (!ready && note) note.textContent = "The map is taking a while to load. Everything else is up to date.";
  }, 10000);

  // As soon as the style is in, before its tiles: your route shows first and the land fills in under it
  map.on("style.load", () => {
    if (gone || styled) return;
    styled = true;
    clearTimeout(slow);
    if (note && said != null) note.textContent = said;
    try {
      restyle(map, c, opts.mode);
    } catch (e) {
      console.warn("restyle", e);
    }
    map.addSource("done", { type: "geojson", data: empty });
    map.addSource("ahead", { type: "geojson", data: empty });
    map.addSource("ends", { type: "geojson", data: empty });
    map.addSource("stops", { type: "geojson", data: empty });
    map.addSource("inbound", { type: "geojson", data: empty });
    map.addLayer({
      id: "inbound",
      type: "line",
      source: "inbound",
      layout: { "line-cap": "round" },
      paint: { "line-color": c.deep, "line-opacity": 0.45, "line-width": 2, "line-dasharray": [1, 2] },
    });
    map.addLayer({
      id: "ahead",
      type: "line",
      source: "ahead",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": c.ahead, "line-width": 3, "line-dasharray": [0.4, 1.8] },
    });
    map.addLayer({
      id: "done",
      type: "line",
      source: "done",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": c.done, "line-width": 4 },
    });
    map.addLayer({
      id: "ends",
      type: "circle",
      source: "ends",
      paint: { "circle-radius": 6, "circle-color": "#ffffff", "circle-stroke-color": c.done, "circle-stroke-width": 3 },
    });
    // Where the train halts (the flight's two cities), named as far as there's room
    map.addLayer({
      id: "stops",
      type: "circle",
      source: "stops",
      filter: ["==", ["get", "end"], 0],
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2, 9, 4.5], "circle-color": c.halo, "circle-stroke-color": c.done, "circle-stroke-width": 1.5 },
    });
    map.addLayer({
      id: "stop-names",
      type: "symbol",
      source: "stops",
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["case", ["==", ["get", "end"], 1], 13, 11],
        "symbol-sort-key": ["-", 1, ["get", "end"]],
        "text-variable-anchor": ["left", "right", "top", "bottom"],
        "text-radial-offset": 0.8,
        "text-justify": "auto",
        "text-max-width": 8,
      },
      paint: { "text-color": c.ink, "text-halo-color": c.halo, "text-halo-width": 1.6 },
    });
    ready = true;
    container.querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show");
    apply(pending);
  });

  return {
    update: apply,
    destroy: () => {
      clearTimeout(slow);
      if (!gone) map.remove();
      gone = true;
    },
  };
}

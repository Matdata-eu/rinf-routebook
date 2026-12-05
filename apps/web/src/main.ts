import * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "./styles.css";
import type { OperationalPoint } from "@routebook/rinf-client";
import type { IndexOp } from "@routebook/rinf-client/network-index";
import { RouteEngine, loadBundle, mergeBundles, type Bundle, type RouteResult } from "./engine.js";
import { transitDatasets } from "@routebook/rinf-client/network-index";
import { bounds, pointAtDistance, type LngLat } from "./geometry.js";
import { buildSearchIndex, searchOps, type SearchEntry } from "./search.js";
import { codeOf, findByCode, loadNetwork, networkFromBundle, opsBounds, opsGeoJson, pickFilter, solsGeoJson, visibleOps, type Network } from "./network.js";
import { markSelected, renderRoutebook } from "./view.js";
import { kindLabel } from "./strip.js";
import { fitZoom, renderSchematic, type SchematicView } from "./schematic.js";
import type { Schematic } from "@routebook/schematic";
import { workerSolver } from "./solver-client.js";
import { DriveView } from "./drive-view.js";
import { LineStrip } from "./line-strip.js";
import { STRIP_ZOOMS } from "./line-strip-model.js";
import { clockText, elapsedText, parseClock, timetable, type TimetableEntry } from "./timetable.js";
import { Protocol as PMTilesProtocol } from "pmtiles";
import { basemaps, headerTransform, isBasemapLayer, labelFonts, loadRuntimeConfig, overlays, pickBasemap, vectorLayers, type Basemap } from "./basemaps.js";
import type { LayerSpecification } from "maplibre-gl";
import { datasetsSummary, fmtDate, loadCatalogue, loadable, pickDataset, provenanceText, readiness, rinfAttribution, examplesFor } from "./datasets.js";
import { openDatasetsDialog } from "./datasets-dialog.js";
import { installDisclaimer, resolveDisclaimer } from "./disclaimer.js";
import { renderBrand } from "./brand.js";
import { loadPlugins, showOverlays } from "./plugins.js";
import { extendRoutebook, overlayLayers } from "@routebook/core-extensions";
import { openHelp } from "./help.js";
import { applyStaticTexts, fmtNumber, installLanguagePicker, lang, t, tn } from "./i18n/index.js";
import { dataBase, describeEnvironment, environmentsOf, pickEnvironment } from "./environment.js";
import { currentTheme, followSystemTheme, mapColors, onThemeChange, setTheme, themedRasterPaint } from "./theme.js";

// the page's own texts in the user's language, before anything else fills or changes them
applyStaticTexts();

// MapLibre 6 loads its worker from a file next to its module: point it at the copy Vite emits
maplibregl.setWorkerUrl(maplibreWorkerUrl);

const params = new URLSearchParams(location.search);
const BASE = import.meta.env.BASE_URL;
// runtime configuration (config.json, written by the server from its settings)
const CONFIG = await loadRuntimeConfig(`${BASE}config.json`);
/** The RINF environments the server has (PROD, UAT) and the one shown: `?env=`, else the server's default. */
const ENVS = environmentsOf(CONFIG);
const ENV = pickEnvironment(ENVS, params.get("env"));
/** The shown environment's data: the base for PROD, uat/ for UAT. */
const DATA = dataBase(BASE, ENV);
// the datasets on offer in that environment
const CATALOGUE = await loadCatalogue(`${DATA}datasets.json`);
const DATASETS = loadable(CATALOGUE.datasets);
// plugins named in config.json: loaded once, before anything is routed (a broken one is skipped)
const PLUGINS = await loadPlugins(CONFIG.plugins, new URL(BASE, location.href).href);
for (const e of PLUGINS.errors) console.warn(`RouteBook plugin not loaded: ${e}`);
const pluginCostModel = CONFIG.costModel ? (snapshot: Parameters<typeof PLUGINS.registry.costModel>[1]) => PLUGINS.registry.costModel(CONFIG.costModel!, snapshot) : undefined;
/** Engine options shared by every RouteEngine: the switches of the bundle and the plugins' cost model. */
const engineOpts = (bundle: Bundle) => ({ ...(bundle.switches ? { switches: bundle.switches } : {}), ...(pluginCostModel ? { costModel: pluginCostModel } : {}) });
const pluginLayers = new Set<string>();
/** The dataset the map and the search are limited to; undefined: all of them. Deep links (`?dataset=`) and the Network picker set it. */
let FILTER = pickFilter(DATASETS, params.get("dataset") ?? params.get("country"), CONFIG.defaultDataset);
const datasetName = (id: string) => CATALOGUE.datasets.find((d) => d.id === id)?.name ?? network?.datasets[id]?.name ?? id;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const status = $("status");
const panel = $("routebook");
const fromInput = $<HTMLInputElement>("from");
const toInput = $<HTMLInputElement>("to");

function setState(state: "loading" | "ready" | "routing" | "routed" | "error", message = ""): void {
  document.body.dataset.state = state;
  status.textContent = message;
  status.classList.toggle("error", state === "error");
  if (state === "error" && message) addDismiss();
}

/** A close button on an error in the status line, so it does not stay until the next action. */
function addDismiss(): void {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "status-dismiss";
  btn.textContent = "×";
  btn.title = t("msg.dismiss");
  btn.setAttribute("aria-label", t("msg.dismissAria"));
  btn.addEventListener("click", () => {
    status.textContent = "";
    status.classList.remove("error");
  });
  status.append(" ", btn);
}

// ---------------------------------------------------------------- map

const BASEMAPS = basemaps(CONFIG, location.href);
const OVERLAYS = overlays(CONFIG, location.href);
let basemap = pickBasemap(BASEMAPS, params.get("base"), CONFIG.defaultBasemap);
const shownOverlays = new Set(params.has("layers") ? (params.get("layers") ?? "").split(",").filter(Boolean) : OVERLAYS.filter((o) => o.visible).map((o) => o.id));

// self-hosted vector basemaps: one Protomaps PMTiles file, read with HTTP range requests
if (BASEMAPS.some((b) => b.vector)) maplibregl.addProtocol("pmtiles", new PMTilesProtocol().tile);
/** key-free glyphs for OP labels (and a vector basemap's place names); without network the labels are simply not drawn */
const FONTS = labelFonts(CONFIG, BASEMAPS);

/** The style layers of a background: one raster layer, or the layers of a vector basemap in the current theme. */
function basemapLayers(b: Basemap): LayerSpecification[] {
  if (b.vector) return vectorLayers(b, currentTheme());
  return [{ id: "basemap", type: "raster", source: "basemap", paint: themedRasterPaint(b.paint, b.aerial, currentTheme()) }];
}

const style: StyleSpecification = {
  version: 8,
  glyphs: FONTS.glyphs,
  sources: { basemap: basemap.source, ...Object.fromEntries(OVERLAYS.map((o) => [`overlay-${o.id}`, o.source])) },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": mapColors().bg } },
    ...basemapLayers(basemap),
    ...OVERLAYS.map((o) => ({
      id: `overlay-${o.id}`,
      type: "raster" as const,
      source: `overlay-${o.id}`,
      paint: o.paint,
      layout: { visibility: shownOverlays.has(o.id) ? ("visible" as const) : ("none" as const) },
    })),
  ],
};

const transformRequest = headerTransform([...(CONFIG.basemaps ?? []), ...(CONFIG.overlays ?? [])], location.href);
const map = new maplibregl.Map({
  container: "map",
  style,
  center: [10.0, 50.0],
  zoom: 3.5,
  maxPitch: 80,
  attributionControl: { compact: true },
  ...(transformRequest ? { transformRequest } : {}),
});
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
if (import.meta.env.DEV) Object.assign(window, { routebookMap: map });
/** Marks the Map layers button while an overlay is on (set by layersControl). */
let markLayersOn = (): void => undefined;
map.addControl(layersControl(), "top-right");

/** Colour of the network lines: MatData ink-muted on a map, near white on imagery. */
const networkColor = (b: Basemap) => (b.aerial ? mapColors().networkOnImagery : mapColors().network);

/** Repaint the map in the current theme (MatData colours: brand route and origin, signal-amber selection). */
function paintMap(): void {
  const c = mapColors();
  type Paint = Parameters<typeof map.setPaintProperty>;
  const set = (layer: string, prop: string, value: unknown) =>
    map.getLayer(layer) && map.setPaintProperty(layer, prop as Paint[1], value as Paint[2]);
  if (map.getLayer("bg") && !document.body.classList.contains("driving")) set("bg", "background-color", c.bg);
  // a vector basemap has a light and a dark style: swap its layers
  if (basemap.vector && map.getLayer("bg")) replaceBasemapLayers(false);
  else for (const [k, v] of Object.entries(themedRasterPaint(basemap.paint, basemap.aerial, currentTheme()))) set("basemap", k, v);
  set("sols", "line-color", networkColor(basemap));
  set("route-casing", "line-color", c.casing);
  set("route", "line-color", c.route);
  set("ops", "circle-color", opColor(c));
  set("ops", "circle-stroke-color", c.halo);
  set("op-labels", "text-color", ["case", ["==", ["get", "routable"], 1], c.label, c.unroutable]);
  set("op-labels", "text-halo-color", c.halo);
  set("endpoints", "circle-color", ["match", ["get", "role"], "from", c.from, c.to]);
  set("endpoints", "circle-stroke-color", c.halo);
  set("selected", "circle-color", c.selected);
  set("selected", "circle-stroke-color", c.selectedRing);
}

/** OP dots: stations darker than other OPs; grey and faint where RINF gives no position on the track network (no route can start or end there). */
function opColor(c: ReturnType<typeof mapColors>): maplibregl.ExpressionSpecification {
  return ["case", ["!=", ["get", "routable"], 1], c.unroutable, ["==", ["get", "station"], 1], c.station, c.op];
}

/** Put the current background's layers in place, under the overlays and the railway layers (and its source too, when it changed). */
function replaceBasemapLayers(newSource: boolean): void {
  for (const l of map.getStyle().layers ?? []) if (isBasemapLayer(l.id)) map.removeLayer(l.id);
  if (newSource) {
    if (map.getSource("basemap")) map.removeSource("basemap");
    map.addSource("basemap", basemap.source);
  }
  // under the overlays, or under the railway lines when there are none
  const above = OVERLAYS.length ? `overlay-${OVERLAYS[0]!.id}` : map.getLayer("sols") ? "sols" : undefined;
  for (const l of basemapLayers(basemap)) map.addLayer(l, above);
}

/** Swap the background imagery in place, under the railway layers. */
function setBasemap(next: Basemap): void {
  if (next.id === basemap.id) return;
  basemap = next;
  replaceBasemapLayers(true);
  if (map.getLayer("sols")) map.setPaintProperty("sols", "line-color", networkColor(next));
  document.querySelectorAll<HTMLInputElement>(".layers-menu input[name=basemap]").forEach((r) => (r.checked = r.value === next.id));
  syncUrl();
}

/** One option of the Map layers menu: a radio (background) or a checkbox (overlay) with its label and a line under it. */
function layerOption(type: "radio" | "checkbox", value: string, label: string, description: string | undefined, checked: boolean, onChange: (on: boolean) => void): HTMLLabelElement {
  const row = document.createElement("label");
  row.className = "layer-opt";
  const input = document.createElement("input");
  input.type = type;
  input.value = value;
  if (type === "radio") input.name = "basemap";
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  const text = document.createElement("span");
  const b = document.createElement("b");
  b.textContent = label;
  text.append(b);
  if (description) {
    const small = document.createElement("small");
    small.textContent = description;
    text.append(small);
  }
  row.append(input, text);
  return row;
}

/**
 * The Map layers button and its menu, as in RINF Atlas: the backgrounds on offer (when there is
 * a choice) and the overlays, OpenRailwayMap first. A dot on the button while an overlay is on.
 */
function layersControl(): maplibregl.IControl {
  const box = document.createElement("div");
  box.className = "maplibregl-ctrl layers-ctrl";
  const group = document.createElement("div");
  group.className = "maplibregl-ctrl-group";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "layers-btn";
  btn.title = t("layers.title");
  btn.setAttribute("aria-label", t("layers.title"));
  btn.setAttribute("aria-haspopup", "true");
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-controls", "layers-menu");
  btn.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 1.8 14.5 5 8 8.2 1.5 5Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="m1.5 8 6.5 3.2L14.5 8M1.5 11l6.5 3.2 6.5-3.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  group.append(btn);
  const menu = document.createElement("div");
  menu.id = "layers-menu";
  menu.className = "layers-menu";
  menu.setAttribute("role", "group");
  menu.setAttribute("aria-label", t("layers.title"));
  menu.hidden = true;
  const title = (text: string) => Object.assign(document.createElement("h2"), { className: "layers-title", textContent: text });
  if (BASEMAPS.length > 1) {
    menu.append(title("Background"));
    for (const b of BASEMAPS) menu.append(layerOption("radio", b.id, b.label, undefined, b.id === basemap.id, (on) => on && setBasemap(b)));
  }
  if (OVERLAYS.length) {
    menu.append(title(BASEMAPS.length > 1 ? t("layers.overlays") : t("layers.title")));
    for (const o of OVERLAYS) menu.append(layerOption("checkbox", o.id, o.label, o.description, shownOverlays.has(o.id), (on) => setOverlay(o.id, on)));
  }
  box.append(group, menu);
  const setOpen = (open: boolean) => {
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  };
  btn.addEventListener("click", () => setOpen(menu.hidden !== false));
  document.addEventListener("pointerdown", (e) => {
    if (!menu.hidden && !box.contains(e.target as Node)) setOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menu.hidden) {
      setOpen(false);
      btn.focus();
    }
  });
  markLayersOn = () => btn.classList.toggle("has-on", shownOverlays.size > 0);
  markLayersOn();
  if (!BASEMAPS.length && !OVERLAYS.length) box.hidden = true;
  return { onAdd: () => box, onRemove: () => box.remove() };
}


function setOverlay(id: string, on: boolean): void {
  if (on) shownOverlays.add(id);
  else shownOverlays.delete(id);
  if (map.getLayer(`overlay-${id}`)) map.setLayoutProperty(`overlay-${id}`, "visibility", on ? "visible" : "none");
  markLayersOn();
  syncUrl();
}

/** Satnav-style follow view of the route (the Drive tab). */
const drive = new DriveView(map, document.querySelector(".stage") as HTMLElement, {
  onPassed: (index) => {
    markSelected(panel, index);
    const row = panel.querySelector<HTMLElement>(`.rb-row[data-index="${index}"]`);
    // keep the row in view without fighting someone scrolling the routebook
    if (row && !panel.matches(":hover")) panel.scrollTo({ top: row.offsetTop - panel.clientHeight / 3, behavior: "smooth" });
  },
  onPosition: (d) => {
    driveAt = d;
    strip.setPosition(d);
    syncUrl();
  },
});

/** The line strip (the Strip tab): the route as vertical bands with times. */
const strip = new LineStrip($("strip"), {
  onPick: (d) => {
    // the nearest visible routebook item, like a click in the schematic
    if (!result) return;
    let best: number | undefined;
    result.routebook.items.forEach((item, index) => {
      if (hiddenKinds.has(item.kind)) return;
      if (best === undefined || Math.abs(item.distance - d) < Math.abs(result!.routebook.items[best]!.distance - d)) best = index;
    });
    if (best === undefined) return;
    markSelected(panel, best);
    selectedDistance = d;
    panel.querySelector(`.rb-row[data-index="${best}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  },
  onToggleStop: (uopid) => {
    if (stops.has(uopid)) stops.delete(uopid);
    else stops.add(uopid);
    updateTimes();
    syncUrl();
  },
  onPosition: (d) => {
    driveAt = d;
    syncUrl();
  },
  onSettings: () => syncUrl(),
  onDeparture: (text) => {
    departure = parseClock(text);
    updateTimes();
    syncUrl();
  },
});

const empty = { type: "FeatureCollection" as const, features: [] };

/** The MapLibre filter for the Network picker: only the chosen dataset's features, or everything. */
function datasetFilter(extra?: maplibregl.ExpressionSpecification): maplibregl.ExpressionSpecification | null {
  const own: maplibregl.ExpressionSpecification | undefined = FILTER ? ["==", ["get", "dataset"], FILTER] : undefined;
  if (own && extra) return ["all", own, extra];
  return own ?? extra ?? null;
}

/** `filter` for a layer specification, left out when there is none (MapLibre rejects an undefined filter). */
function withFilter(f: maplibregl.ExpressionSpecification | null): { filter?: maplibregl.ExpressionSpecification } {
  return f ? { filter: f } : {};
}

function applyFilter(): void {
  if (!map.getLayer("ops")) return;
  map.setFilter("sols", datasetFilter());
  map.setFilter("ops", datasetFilter());
  map.setFilter("op-labels", datasetFilter(["==", ["get", "station"], 1]));
}

/** The railway layers from the network index: every section of line and operational point on offer. */
function addLayers(net: Network): void {
  map.addSource("sols", { type: "geojson", data: solsGeoJson(net), attribution: rinfAttribution(credit(imNamesOf(net))) });
  map.addSource("ops", { type: "geojson", data: opsGeoJson(net) });
  // lineMetrics: the Drive view colours the travelled part of the route by line-progress
  map.addSource("route", { type: "geojson", data: empty, lineMetrics: true });
  map.addSource("endpoints", { type: "geojson", data: empty });
  map.addSource("selected", { type: "geojson", data: empty });
  const c = mapColors();

  map.addLayer({ id: "sols", type: "line", source: "sols", ...withFilter(datasetFilter()), paint: { "line-color": networkColor(basemap), "line-width": ["interpolate", ["linear"], ["zoom"], 5, 1, 10, 2.5] } });
  map.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.casing, "line-width": ["interpolate", ["linear"], ["zoom"], 5, 6, 12, 12] } });
  map.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.route, "line-width": ["interpolate", ["linear"], ["zoom"], 5, 3.5, 12, 7] } });
  map.addLayer({
    id: "ops",
    type: "circle",
    source: "ops",
    ...withFilter(datasetFilter()),
    // OPs a route can use are drawn over those it cannot
    layout: { "circle-sort-key": ["get", "routable"] },
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, ["case", ["==", ["get", "station"], 1], 2.5, 1.5], 11, ["case", ["==", ["get", "station"], 1], 7, 4]],
      "circle-color": opColor(c),
      "circle-opacity": ["case", ["==", ["get", "routable"], 1], 1, 0.55],
      "circle-stroke-color": c.halo,
      "circle-stroke-width": 1,
      "circle-stroke-opacity": ["case", ["==", ["get", "routable"], 1], 1, 0.55],
    },
  });
  map.addLayer({
    id: "op-labels",
    type: "symbol",
    source: "ops",
    minzoom: 8,
    ...withFilter(datasetFilter(["==", ["get", "station"], 1])),
    layout: { "text-field": ["get", "name"], "text-font": [FONTS.font], "text-size": 12, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true },
    paint: { "text-color": ["case", ["==", ["get", "routable"], 1], c.label, c.unroutable], "text-halo-color": c.halo, "text-halo-width": 1.5 },
  });
  map.addLayer({ id: "endpoints", type: "circle", source: "endpoints", paint: { "circle-radius": 9, "circle-color": ["match", ["get", "role"], "from", c.from, c.to], "circle-stroke-color": c.halo, "circle-stroke-width": 3 } });
  map.addLayer({ id: "selected", type: "circle", source: "selected", paint: { "circle-radius": 10, "circle-color": c.selected, "circle-stroke-color": c.selectedRing, "circle-stroke-width": 3 } });

  // hover: the OP's name and what a click does; click: origin, then destination, then a new origin
  const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: "op-hover", maxWidth: "300px" });
  const opAt = (e: maplibregl.MapLayerMouseEvent) => {
    // a routable OP wins over an unroutable one drawn at the same spot
    const keys = (e.features ?? []).map((f) => f.properties?.key as string | undefined);
    const ops = keys.map((k) => (k ? network?.byKey.get(k) : undefined)).filter((o): o is IndexOp => !!o);
    return ops.find((o) => o.routable) ?? ops[0];
  };
  map.on("mousemove", "ops", (e) => {
    const op = opAt(e);
    if (!op || document.body.classList.contains("driving")) return;
    map.getCanvas().style.cursor = op.routable ? "pointer" : "not-allowed";
    hover.setLngLat([op.lon!, op.lat!]).setDOMContent(opHoverContent(op)).addTo(map);
  });
  map.on("mouseleave", "ops", () => {
    map.getCanvas().style.cursor = "";
    hover.remove();
  });
  map.on("click", "ops", (e) => {
    const op = opAt(e);
    if (!op || document.body.classList.contains("driving")) return;
    pickOnMap(op);
    hover.setDOMContent(opHoverContent(op));
  });
}

/** What a click on an OP does now: start a new route from it, or end the route there. */
function nextRole(): "from" | "to" {
  return selection.from && !selection.to ? "to" : "from";
}

function opHoverContent(op: IndexOp): HTMLElement {
  const box = document.createElement("div");
  box.className = "op-popup";
  const name = document.createElement("strong");
  name.textContent = op.name;
  const code = document.createElement("span");
  code.textContent = ` ${op.uopid}${FILTER ? "" : ` · ${datasetName(op.dataset)}`}`;
  const hint = document.createElement("small");
  if (!op.routable) {
    hint.className = "warn";
    hint.textContent = t("hint.notRoutable");
  } else if (selection.from?.dataset === op.dataset && selection.from.uopid === op.uopid && !selection.to) {
    hint.textContent = t("hint.origin");
  } else {
    hint.textContent = t(nextRole() === "to" ? "hint.routeTo" : selection.from ? "hint.newRouteFrom" : "hint.routeFrom");
  }
  box.append(name, code, hint);
  return box;
}

/**
 * A click on an OP: the first one is the origin, the next the destination; with a route on the
 * map, a click starts a new one from there. OPs without a position on the tracks are refused.
 */
function pickOnMap(op: IndexOp): void {
  if (!op.routable) {
    setState(result ? "routed" : "ready", t("status.notRoutable", { name: op.name }));
    status.classList.add("error");
    addDismiss();
    return;
  }
  if (nextRole() === "to") {
    if (selection.from?.uopid === op.uopid && selection.from.dataset === op.dataset) return;
    setEndpoint("to", op);
    return;
  }
  delete selection.to;
  clearVia();
  toInput.value = "";
  setEndpoint("from", op);
}

/** Argument of rinfAttribution for an optional IM name. */
function credit(imName: string | undefined): { imName?: string; name?: string; country: string } {
  return { country: "", ...(imName ? { imName } : {}) };
}

/** The infrastructure managers of the datasets on offer, for the data credit; one name when there is one dataset. */
function imNamesOf(net: Network): string | undefined {
  const ids = FILTER ? [FILTER] : Object.keys(net.datasets);
  const names = [...new Set(ids.map((id) => net.datasets[id]?.imName ?? CATALOGUE.datasets.find((d) => d.id === id)?.imName).filter((n): n is string => !!n))];
  if (!names.length) return undefined;
  return names.length <= 3 ? names.join(", ") : t("ims.many", { count: names.length });
}

// ---------------------------------------------------------------- state

/** The network index (search and map); the bundles load on demand into `engines`. */
let network: Network | undefined;
/** Loaded datasets: the routing engine of each, kept for the session. */
const engines = new Map<string, { engine: RouteEngine; bundle: Bundle }>();
const loading = new Map<string, Promise<{ engine: RouteEngine; bundle: Bundle }>>();
/** How many full bundles the browser keeps; the ones a route needs are never dropped. */
const MAX_LOADED = 6;
let searchIndex: SearchEntry<IndexOp>[] = [];
/** The route asked for; `via` (from `?via=`, e.g. a plan opened from RINF Routing) holds the points it must pass, in order. */
const selection: { from?: IndexOp; to?: IndexOp; via?: IndexOp[]; unknownVia?: string[] } = {};
/** Drop the points a given route had to pass (the user chose another route). */
function clearVia(): void {
  delete selection.via;
  delete selection.unknownVia;
}
/** The route, with the engine that computed it and the datasets it runs through (one, or several joined by border links). */
type Routed = RouteResult & { engine: RouteEngine; datasets: string[] };
let result: Routed | undefined;
/** The engine of the last set of datasets routed across, rebuilt when the set changes. */
let merged: { key: string; engine: RouteEngine; bundle: Bundle } | undefined;
/** How many datasets one route may run through. */
const MAX_TRANSIT = 6;
/** Routes requested while a bundle was loading are superseded by the next one. */
let computeToken = 0;
type View = "map" | "schematic" | "strip" | "drive";
const VIEWS: View[] = ["map", "schematic", "strip", "drive"];
/** `?debug=schematic`: outlines the solver's windows in the schematic. */
const DEBUG_SCHEMATIC = params.get("debug") === "schematic";
let view: View = VIEWS.find((v) => v === params.get("view")) ?? "map";
/** Timetable: departure from the origin (epoch ms today, from ?dep=08:15) and the OPs stopped at (?stops=UOPID,UOPID) */
let departure = parseClock(params.get("dep"));
const stops = new Set((params.get("stops") ?? "").split(",").filter(Boolean));
let times: TimetableEntry[] | undefined;
/** train position and autoplay from the URL, used for the first route only */
let driveStart: { at?: number; play?: boolean } | undefined = {
  ...(params.has("at") ? { at: Number(params.get("at")) || 0 } : {}),
  ...(params.get("play") === "1" ? { play: true } : {}),
};
let driveAt: number | undefined;
let schematic: { result: RouteResult; layout: Schematic } | undefined;
/** HiGHS in a Web Worker: the schematic is drawn with the heuristic layout first, then redrawn with the solver layout. */
const solver = workerSolver();
let schematicZoom = 1;
let schematicView: SchematicView | undefined;
let selectedDistance: number | undefined;

/** routebook-<name>, like the theme and the disclaimer keys; the old dotted key is read once and moved */
const STORAGE_KEY = "routebook-hidden-kinds";
const hiddenKinds = new Set<string>(
  (() => {
    try {
      const old = localStorage.getItem("routebook.hiddenKinds");
      if (old !== null && localStorage.getItem(STORAGE_KEY) === null) localStorage.setItem(STORAGE_KEY, old);
      localStorage.removeItem("routebook.hiddenKinds");
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as string[];
    } catch {
      return [];
    }
  })(),
);

function setEndpoint(role: "from" | "to", op: IndexOp | undefined): void {
  if (op && !op.routable) {
    (role === "from" ? fromInput : toInput).value = selection[role]?.name ?? "";
    setState(document.body.dataset.state === "routed" ? "routed" : "ready", t("status.notRoutable", { name: op.name }));
    status.classList.add("error");
    addDismiss();
    return;
  }
  if (op) selection[role] = op;
  else delete selection[role];
  // another origin or destination is another route: the points of the one given no longer apply
  clearVia();
  (role === "from" ? fromInput : toInput).value = op ? op.name : "";
  update();
}

function opLngLat(op: Pick<IndexOp, "lon" | "lat">): LngLat | undefined {
  return op.lon !== undefined && op.lat !== undefined ? [op.lon, op.lat] : undefined;
}

/**
 * Keep the URL in step with the app, at most twice a second: Safari refuses more than 100
 * history.replaceState calls in 30 s, and a running train or a drag would otherwise make them.
 */
let urlWrittenAt = 0;
let urlTimer: ReturnType<typeof setTimeout> | undefined;
function syncUrl(): void {
  const wait = urlWrittenAt + 500 - Date.now();
  if (wait <= 0) return writeUrl();
  urlTimer ??= setTimeout(() => {
    urlTimer = undefined;
    writeUrl();
  }, wait);
}

function writeUrl(): void {
  urlWrittenAt = Date.now();
  const url = new URL(location.href);
  for (const role of ["from", "to"] as const) {
    const op = selection[role];
    if (op && network) url.searchParams.set(role, codeOf(network, op, FILTER));
    else url.searchParams.delete(role);
  }
  setParam(url, "via", (selection.via?.length || selection.unknownVia?.length) && network ? [...(selection.via ?? []).map((op) => codeOf(network!, op, FILTER)), ...(selection.unknownVia ?? [])].join(",") : undefined);
  if (view !== "map") url.searchParams.set("view", view);
  else url.searchParams.delete("view");
  if ((view === "drive" || view === "strip") && driveAt !== undefined && selection.from && selection.to) url.searchParams.set("at", String(Math.round(driveAt)));
  else url.searchParams.delete("at");
  url.searchParams.delete("play");
  setParam(url, "dep", departure !== undefined ? clockText(departure) : undefined);
  setParam(url, "stops", stops.size ? [...stops].join(",") : undefined);
  setParam(url, "km", view === "strip" && strip.settings.zoom !== 10 ? String(strip.settings.zoom) : undefined);
  setParam(url, "ahead", view === "strip" && !strip.settings.aheadUp ? "down" : undefined);
  const defaultBase = pickBasemap(BASEMAPS, null, CONFIG.defaultBasemap);
  if (basemap.id !== defaultBase.id) url.searchParams.set("base", basemap.id);
  else url.searchParams.delete("base");
  const defaultLayers = OVERLAYS.filter((o) => o.visible).map((o) => o.id).join(",");
  const layers = OVERLAYS.filter((o) => shownOverlays.has(o.id)).map((o) => o.id).join(",");
  if (layers !== defaultLayers) url.searchParams.set("layers", layers);
  else url.searchParams.delete("layers");
  url.searchParams.delete("country");
  setParam(url, "env", ENV !== ENVS[0] ? ENV.key : undefined);
  // the filter, when it is not what the app would pick on its own
  const own = pickFilter(DATASETS, null, CONFIG.defaultDataset);
  if (FILTER !== own) url.searchParams.set("dataset", FILTER ?? "all");
  else url.searchParams.delete("dataset");
  try {
    history.replaceState(null, "", url);
  } catch {
    /* the browser refuses for now: the next change writes it */
  }
}

function setParam(url: URL, key: string, value: string | undefined): void {
  if (value !== undefined) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
}

/** Recompute the timetable (departure, stops) and show it in the strip and the routebook. */
function updateTimes(): void {
  times = result ? timetable(result.routebook, { departure: departure ?? 0, stops }) : undefined;
  strip.setTimes(times, true, departure !== undefined ? clockText : elapsedText);
  drawRoutebook();
}

function update(): void {
  syncUrl();

  const endpoints = (["from", "to"] as const).flatMap((role) => {
    const op = selection[role];
    const p = op && opLngLat(op);
    return p ? [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: p }, properties: { role } }] : [];
  });
  (map.getSource("endpoints") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: endpoints });
  (map.getSource("selected") as GeoJSONSource | undefined)?.setData(empty);

  if (!network) return;
  if (!selection.from || !selection.to) {
    result = undefined;
    computeToken++;
    (map.getSource("route") as GeoJSONSource | undefined)?.setData(empty);
    panel.replaceChildren(intro());
    drawSchematic();
    strip.set(undefined);
    if (view === "drive") drive.start(undefined);
    updateProvenance();
    setState("ready", selection.from && !selection.to ? t("status.pickDestination") : selection.to ? t("status.pickOrigin") : "");
    return;
  }
  setState("routing", "Routing…");
  // let the status paint before the (synchronous) routing
  const token = ++computeToken;
  setTimeout(() => void compute(token), 0);
}

/** The routing engine of a dataset: the bundle is fetched the first time a route needs it, then kept. */
function loadEngine(id: string): Promise<{ engine: RouteEngine; bundle: Bundle }> {
  const have = engines.get(id);
  if (have) return Promise.resolve(have);
  let pending = loading.get(id);
  if (!pending) {
    pending = loadBundle(`${DATA}${id}`, fetch, lang())
      .then((bundle) => {
        const loaded = { engine: new RouteEngine(bundle.snapshot, engineOpts(bundle)), bundle };
        // keep the browser's memory in check: drop the datasets loaded longest ago, never the route's
        for (const [old] of engines) {
          if (engines.size < MAX_LOADED) break;
          if (!result?.datasets.includes(old)) engines.delete(old);
        }
        engines.set(id, loaded);
        return loaded;
      })
      .finally(() => loading.delete(id));
    loading.set(id, pending);
  }
  return pending;
}

/** The full OP behind an index entry, in its loaded bundle (a border point declared twice: the routable one). */
function fullOp(bundle: Bundle, op: IndexOp): OperationalPoint {
  const hits = bundle.snapshot.ops.filter((o) => o.uopid === op.uopid);
  const found = hits.find((o) => o.points.length || o.areas.length) ?? hits[0];
  if (!found) throw new Error(t("err.notInData", { name: op.name, code: op.uopid, dataset: datasetName(op.dataset) }));
  return found;
}

/**
 * The engine for a route from `from` to `to`: the dataset's own when both are in one, else one
 * built over every dataset the route runs through (the chain of border links between the two),
 * loading the bundles that are not there yet.
 */
async function engineFor(from: IndexOp, to: IndexOp, via: IndexOp[], token: number): Promise<{ engine: RouteEngine; datasets: string[]; ops: [OperationalPoint, OperationalPoint]; via: OperationalPoint[] } | undefined> {
  // the networks of each leg in turn, each one once
  const stops = [from, ...via, to];
  const chain: string[] = [];
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!, b = stops[i]!;
    const leg = transitDatasets(network!.borders.links, a, b);
    if (!leg) {
      const hint = network!.borders.links.length ? t("err.noChain") : t("err.noBorderLinks");
      throw new Error(t("err.notJoined", { from: a.name, fromDataset: datasetName(a.dataset), to: b.name, toDataset: datasetName(b.dataset), reason: hint }));
    }
    for (const id of leg) if (!chain.includes(id)) chain.push(id);
  }
  if (chain.length > MAX_TRANSIT) throw new Error(t("err.tooManyNetworks", { from: from.name, to: to.name, count: chain.length, list: chain.map(datasetName).join(", "), max: MAX_TRANSIT }));
  const missing = chain.filter((id) => !engines.has(id));
  if (missing.length) setState("routing", t("status.loadingNetworks", { list: missing.map(datasetName).join(", ") }));
  const parts = await Promise.all(chain.map(async (id) => ({ id, ...(await loadEngine(id)) })));
  if (token !== computeToken) return undefined;
  const bundleOf = (op: IndexOp) => parts.find((p) => p.id === op.dataset)!.bundle;
  const ops: [OperationalPoint, OperationalPoint] = [fullOp(bundleOf(from), from), fullOp(bundleOf(to), to)];
  const passes = via.map((op) => fullOp(bundleOf(op), op));
  if (chain.length === 1) return { engine: parts[0]!.engine, datasets: chain, ops, via: passes };
  const key = chain.join("+");
  let joined = merged?.key === key ? merged : undefined;
  if (!joined) {
    setState("routing", t("status.joining", { list: chain.map(datasetName).join(", ") }));
    await new Promise((r) => setTimeout(r, 0)); // let the status paint
    if (token !== computeToken) return undefined;
    const { bundle, networks } = mergeBundles(parts.map((p) => ({ id: p.id, bundle: p.bundle, label: datasetName(p.id) })), network!.borders.links);
    joined = merged = { key, bundle, engine: new RouteEngine(bundle.snapshot, { ...engineOpts(bundle), networks }) };
  }
  return { engine: joined.engine, datasets: chain, ops, via: passes };
}

async function compute(token: number): Promise<void> {
  const { from, to, via = [], unknownVia } = selection;
  if (!network || !from || !to) return;
  try {
    if (unknownVia?.length) throw new Error(t("route.viaUnknown", { codes: unknownVia.join(", ") }));
    const found = await engineFor(from, to, via, token);
    if (!found) return;
    const { engine, datasets, ops } = found;
    const t0 = performance.now();
    result = { ...engine.route(ops[0], ops[1], found.via), engine, datasets };
    const warning = await extendWithPlugins(result, engine.snapshot, datasets);
    if (token !== computeToken) return;
    void drawPluginOverlays(engine.snapshot, result.routebook.route);
    drive.setNetwork(engine.snapshot.geometry ?? {});
    const ms = Math.round(performance.now() - t0);
    (map.getSource("route") as GeoJSONSource).setData({
      type: "Feature",
      geometry: { type: "LineString", coordinates: result.geometry.coordinates },
      properties: {},
    });
    fitRoute();
    selectedDistance = undefined;
    times = timetable(result.routebook, { departure: departure ?? 0, stops });
    drawRoutebook();
    drawSchematic();
    strip.set(result.routebook, times);
    strip.setTimes(times, true, departure !== undefined ? clockText : elapsedText);
    if (driveStart?.at !== undefined && view === "strip") strip.setPosition(driveStart.at);
    if (view === "drive") {
      drive.start(result, { at: 0, play: false, ...driveStart });
      driveStart = undefined;
    }
    updateProvenance(result.datasets);
    setState("routed", `${t("status.routed", { km: fmtNumber(result.routebook.length / 1000, 1), items: result.routebook.items.length, ms })}${warning ? `. ${warning}` : ""}`);
  } catch (e) {
    if (token !== computeToken) return;
    result = undefined;
    updateProvenance();
    (map.getSource("route") as GeoJSONSource).setData(empty);
    panel.replaceChildren(intro());
    drawSchematic();
    strip.set(undefined);
    if (view === "drive") drive.start(undefined);
    setState("error", e instanceof Error ? e.message : String(e));
  }
}

/** Add the plugins' items to the routebook; on a failure the core routebook stays and a warning is returned. */
async function extendWithPlugins(routed: Routed, snapshot: RouteEngine["snapshot"], datasets: string[]): Promise<string | undefined> {
  if (!PLUGINS.registry.itemProviders().length) return undefined;
  try {
    routed.routebook = await extendRoutebook(PLUGINS.registry, snapshot, routed.routebook, { datasets });
    return undefined;
  } catch (e) {
    console.warn("RouteBook plugin failed", e);
    return t("plugins.leftOut", { error: e instanceof Error ? e.message : String(e) });
  }
}

/** The plugins' map overlays, for the current route (or none). */
async function drawPluginOverlays(snapshot: RouteEngine["snapshot"], route?: RouteResult["routebook"]["route"]): Promise<void> {
  if (!PLUGINS.registry.overlays().length) return;
  const layers = await overlayLayers(PLUGINS.registry, { snapshot, ...(route ? { route } : {}) }, (id, e) => console.warn(`RouteBook overlay ${id} failed`, e));
  showOverlays(map, layers, pluginLayers, { before: "route-casing", color: mapColors().selected });
}

function drawRoutebook(): void {
  if (!result) return;
  const rb = result.routebook;
  renderRoutebook(panel, rb, { hiddenKinds, onSelect: selectItem, ...(times ? { times, timeText: departure !== undefined ? clockText : elapsedText } : {}) });
}

/** Select a routebook item: highlight the row, mark it on the map and in the schematic. */
function selectItem(index: number): void {
  const item = result?.routebook.items[index];
  if (!item || !result) return;
  markSelected(panel, index);
  if (view === "drive") {
    drive.seek(item.distance);
    return;
  }
  selectedDistance = item.distance;
  schematicView?.moveMarker(item.distance);
  strip.select(item.distance);
  const p = pointAtDistance(result.geometry, item.distance);
  if (!p) return;
  (map.getSource("selected") as GeoJSONSource).setData({ type: "Feature", geometry: { type: "Point", coordinates: p }, properties: {} });
  if (view === "map") map.easeTo({ center: p, zoom: Math.max(map.getZoom(), 14), duration: 500 });
  else map.jumpTo({ center: p, zoom: Math.max(map.getZoom(), 14) });
}

let mapNeedsFit = false;

function fitRoute(): void {
  const b = result && bounds(result.geometry.coordinates);
  if (!b) return;
  if (view !== "map") {
    mapNeedsFit = view !== "drive" || mapNeedsFit; // a hidden map has no size to fit into
    return;
  }
  mapNeedsFit = false;
  map.fitBounds(b, { padding: 50, duration: 0, maxZoom: 13 });
}

// ---------------------------------------------------------------- schematic

const schematicScroll = $("sch-scroll");
const schematicStatus = $("sch-status");

/** Draw the schematic again with the view where it is: the same route distance and the route line at the same place. */
function redrawSchematicInPlace(): void {
  const box = schematicScroll;
  const old = schematicView;
  if (!old) return drawSchematic();
  // keep the route distance at the left edge (or in the middle) of the view where it is
  const anchorPx = box.scrollLeft > 0 ? box.clientWidth / 2 : 0;
  const at = old.distanceAt(box.scrollLeft + anchorPx);
  const above = old.routeY - box.scrollTop;
  drawSchematic();
  if (!schematicView) return;
  box.scrollLeft = schematicView.pxAt(at) - anchorPx;
  box.scrollTop = schematicView.routeY - above;
}

function drawSchematic(): void {
  const first = schematic?.result !== result;
  schematicView = undefined;
  if (view !== "schematic") return;
  if (!result) {
    const d = document.createElement("p");
    d.className = "sch-empty";
    d.textContent = t("sch.empty");
    schematicScroll.replaceChildren(d);
    return;
  }
  if (schematic?.result !== result) {
    solver.cancel();
    const entry = { result } as unknown as { result: RouteResult; layout: Schematic; latest?: () => Schematic };
    const show = (state: string, text: string, tip = "") => {
      schematicScroll.dataset.layout = state;
      schematicStatus.textContent = text;
      schematicStatus.title = tip;
    };
    // the windows are redrawn as they are solved, at most twice a second
    let timer = 0;
    const redraw = () => {
      timer = 0;
      if (schematic !== entry || !entry.latest) return;
      entry.layout = entry.latest();
      delete entry.latest;
      if (view === "schematic" && schematicView) redrawSchematicInPlace();
    };
    const { heuristic, solved } = result.engine.schematics(result, solver, (partial, done, total) => {
      if (schematic !== entry) return;
      entry.latest = partial;
      show("refining", t("sch.refiningCount", { done, total }));
      timer ||= window.setTimeout(redraw, 500);
    });
    entry.layout = heuristic;
    schematic = entry;
    show("heuristic", t("sch.refining"), t("sch.refiningTip"));
    void solved.then((layout) => {
      if (schematic !== entry) return;
      window.clearTimeout(timer);
      entry.latest = () => layout;
      const windows = layout.windows ?? [];
      const kept = windows.filter((w) => w.status !== "solved" && w.status !== "time-limit");
      const limited = windows.filter((w) => w.status === "time-limit").length;
      const km = (w: { from: number; to: number }) => `km ${fmtNumber(Math.max(0, w.from) / 1000, 1)}`;
      if (kept.length)
        show(
          "partial",
          t("sch.keptQuick", { kept: kept.length, total: windows.length }),
          t("sch.noSolverLayout", { list: kept.map(km).join(", ") }),
        );
      else show("solved", "", limited ? tn("sch.timeLimit", limited) : "");
      redraw();
    });
  }
  const rb = result.routebook;
  const visible = rb.items.map((item, index) => ({ item, index })).filter(({ item }) => !hiddenKinds.has(item.kind));
  schematicView = renderSchematic(schematicScroll, schematic.layout, rb, {
    zoom: schematicZoom,
    ...(DEBUG_SCHEMATIC ? { debug: true } : {}),
    ...(selectedDistance !== undefined ? { selectedDistance } : {}),
    onPick: (distance) => {
      // nearest visible routebook item
      let best = visible[0];
      for (const v of visible) if (Math.abs(v.item.distance - distance) < Math.abs((best?.item.distance ?? Infinity) - distance)) best = v;
      if (!best) return;
      selectItem(best.index);
      panel.querySelector(`.rb-row[data-index="${best.index}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    },
  });
  // a new route opens with the route line in the middle of the view
  if (first || schematicScroll.dataset.centred !== "1") {
    schematicScroll.scrollTop = Math.max(0, schematicView.routeY - schematicScroll.clientHeight / 2);
    schematicScroll.dataset.centred = schematicScroll.clientHeight > 0 ? "1" : "0";
  }
}

function setView(next: View): void {
  const leavingDrive = view === "drive" && next !== "drive";
  view = next;
  $("map").hidden = next === "schematic" || next === "strip";
  $("schematic").hidden = next !== "schematic";
  $("strip").hidden = next !== "strip";
  document.body.dataset.view = next;
  for (const v of VIEWS) {
    $(`tab-${v}`).setAttribute("aria-selected", String(next === v));
    // one tab stop for the tab list; the arrow keys move between the tabs
    $(`tab-${v}`).tabIndex = next === v ? 0 : -1;
  }
  if (next !== "drive") drive.stop();
  if (next !== "strip") strip.pause();
  else strip.shown();
  if (next === "map") {
    map.resize();
    if (mapNeedsFit || leavingDrive) fitRoute();
  } else if (next === "drive" && network) {
    map.resize();
    if (selection.from && selection.to && result) {
      drive.start(result, driveStart ?? {});
      driveStart = undefined;
    } else drive.start(undefined);
  }
  drawSchematic();
  syncUrl();
}

const MIN_ZOOM = 0.005;
const MAX_ZOOM = 8;

/** Zoom the schematic, keeping the route distance under `anchorPx` (default: the middle of the view) in place. */
function zoomSchematic(factor: number, anchorPx = schematicScroll.clientWidth / 2): void {
  const box = schematicScroll;
  const at = schematicView?.distanceAt(box.scrollLeft + anchorPx);
  schematicZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, schematicZoom * factor));
  drawSchematic();
  if (at !== undefined && schematicView) box.scrollLeft = schematicView.pxAt(at) - anchorPx;
}

function fitSchematic(): void {
  if (!schematic || !result) return;
  schematicZoom = fitZoom(schematic.layout, result.routebook, schematicScroll.clientWidth, MIN_ZOOM, MAX_ZOOM);
  drawSchematic();
  schematicScroll.scrollLeft = 0;
}

// Ctrl / Cmd + wheel (and pinch on a touchpad) zooms at the cursor; wheel events are gathered per frame
let wheelFactor = 1;
let wheelAnchor = 0;
let wheelFrame = 0;
schematicScroll.addEventListener(
  "wheel",
  (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    wheelFactor *= Math.exp(-e.deltaY * unit * 0.002);
    wheelAnchor = e.clientX - schematicScroll.getBoundingClientRect().left;
    if (wheelFrame) return;
    wheelFrame = requestAnimationFrame(() => {
      wheelFrame = 0;
      const f = wheelFactor;
      wheelFactor = 1;
      zoomSchematic(f, wheelAnchor);
    });
  },
  { passive: false },
);

function intro(): HTMLElement {
  const d = document.createElement("div");
  d.className = "intro";
  d.innerHTML = `<h2>RouteBook</h2>
    <p>Click an operational point on the map for the origin, then another for the destination; the next click starts a new route. Or type a station name above.</p>
    <p class="muted">Grey points have no position on the track network in RINF, so a route cannot start or end there. The <b>?</b> button explains what RINF must contain for a route.</p>
    <p>The route is computed on the RINF micro topology (track level). The routebook lists what you meet along the way: lines, speed, gradient, tunnels, signals, switches and km posts.</p>
`;
  // a dataset Routebook cannot route on: say so before anyone tries
  const shown = FILTER ? CATALOGUE.datasets.find((x) => x.id === FILTER) : undefined;
  const ready = shown && readiness(shown, routableCounts()[shown.id]);
  if (shown && ready && ready.level === "unusable") {
    const p = document.createElement("p");
    p.className = "intro-warn";
    p.textContent = t("status.noRouteIn", { name: shown.name, detail: ready.detail ?? ready.label });
    d.append(p);
  }
  // the examples of the chosen dataset, or of every dataset on offer that has some
  const ids = FILTER ? [FILTER] : DATASETS.map((d) => d.id);
  const examples = ids.flatMap((id) => examplesFor(id, CONFIG.examples).map((e) => ({ ...e, dataset: id })));
  if (examples.length) {
    const p = document.createElement("p");
    p.className = "muted";
    p.append(t("search.examples"));
    examples.forEach((e, i) => {
      if (i) p.append(" · ");
      const a = document.createElement("a");
      const q = new URLSearchParams({ ...(ENV !== ENVS[0] ? { env: ENV.key } : {}), ...(DATASETS.length > 1 ? { dataset: e.dataset } : {}), from: e.from, to: e.to });
      a.href = `?${q}`;
      a.textContent = e.label ?? `${e.from} → ${e.to}`;
      p.append(a);
    });
    d.append(p);
  }
  return d;
}

// ---------------------------------------------------------------- controls

function attachAutocomplete(input: HTMLInputElement, role: "from" | "to"): void {
  const list = document.createElement("ul");
  list.className = "ac-list";
  list.id = `${role}-list`;
  list.setAttribute("role", "listbox");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-autocomplete", "list");
  input.after(list);
  let options: IndexOp[] = [];
  let active = -1;

  const close = () => {
    list.replaceChildren();
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  };
  const pick = (op: IndexOp) => {
    close();
    setEndpoint(role, op);
    input.blur();
  };
  const render = () => {
    list.replaceChildren(
      ...options.map((op, i) => {
        const li = document.createElement("li");
        li.setAttribute("role", "option");
        li.id = `${list.id}-${i}`;
        li.setAttribute("aria-selected", String(i === active));
        li.className = `${i === active ? "active" : ""}${op.routable ? "" : " unroutable"}`.trim();
        const n = document.createElement("span");
        n.textContent = op.name;
        const c = document.createElement("small");
        c.textContent = `${FILTER ? op.uopid : `${op.uopid} · ${datasetName(op.dataset)}`}${op.routable ? "" : ` · ${t("search.notOnNetwork")}`}`;
        if (!op.routable) li.title = t("search.notRoutable");
        li.append(n, c);
        li.addEventListener("mousedown", (e) => {
          e.preventDefault();
          pick(op);
        });
        return li;
      }),
    );
    list.hidden = options.length === 0;
    input.setAttribute("aria-expanded", String(options.length > 0));
    if (active >= 0 && options.length) input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
    else input.removeAttribute("aria-activedescendant");
  };
  input.addEventListener("input", () => {
    options = searchOps(searchIndex, input.value);
    active = options.length ? 0 : -1;
    render();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!options.length) return;
      active = (active + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length;
      render();
    } else if (e.key === "Enter") {
      const op = options[active];
      if (op) {
        e.preventDefault();
        pick(op);
      }
    } else if (e.key === "Escape") {
      close();
    }
  });
  input.addEventListener("blur", () => {
    setTimeout(close, 100);
    const cur = selection[role];
    if (!input.value.trim()) {
      if (cur) setEndpoint(role, undefined);
    } else if (cur && input.value !== cur.name) {
      input.value = cur.name;
    }
  });
  input.addEventListener("focus", () => input.select());
  close();
}

function buildFilters(): void {
  const box = $("filters");
  for (const kind of ["line", "change", "speed", "gradient", "op", "tunnel", "separation", "signal", "switch", "levelCrossing", "kmPost"]) {
    const label = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = !hiddenKinds.has(kind);
    cb.addEventListener("change", () => {
      if (cb.checked) hiddenKinds.delete(kind);
      else hiddenKinds.add(kind);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify([...hiddenKinds]));
      } catch {
        /* storage unavailable: keep in memory */
      }
      drawRoutebook();
      drawSchematic();
    });
    label.append(cb, document.createTextNode(` ${kindLabel(kind)}`));
    box.append(label);
  }
}

$("swap").addEventListener("click", () => {
  const { from, to } = selection;
  delete selection.from;
  delete selection.to;
  if (to) selection.from = to;
  if (from) selection.to = from;
  if (selection.via) selection.via = [...selection.via].reverse();
  fromInput.value = selection.from?.name ?? "";
  toInput.value = selection.to?.name ?? "";
  update();
});
$("clear").addEventListener("click", () => {
  delete selection.from;
  delete selection.to;
  clearVia();
  fromInput.value = toInput.value = "";
  update();
});
// the view tabs: a click, or the arrow keys, Home and End when one has focus (WAI-ARIA tabs pattern)
for (const v of VIEWS) $(`tab-${v}`).addEventListener("click", () => setView(v));
$("tab-map").parentElement!.addEventListener("keydown", (e) => {
  const i = VIEWS.indexOf(view);
  const next = e.key === "ArrowRight" ? (i + 1) % VIEWS.length : e.key === "ArrowLeft" ? (i + VIEWS.length - 1) % VIEWS.length : e.key === "Home" ? 0 : e.key === "End" ? VIEWS.length - 1 : -1;
  if (next < 0) return;
  e.preventDefault();
  setView(VIEWS[next]!);
  $(`tab-${VIEWS[next]}`).focus();
});
// Enter in From or To picks from the list; the form itself never submits
document.querySelector("form.picker")?.addEventListener("submit", (e) => e.preventDefault());
strip.configure({
  ...(STRIP_ZOOMS.some((z) => String(z) === params.get("km")) ? { zoom: Number(params.get("km")) } : {}),
  aheadUp: params.get("ahead") !== "down",
});
strip.setDepartureText(departure !== undefined ? clockText(departure) : "");
$("sch-in").addEventListener("click", () => zoomSchematic(1.5));
$("sch-out").addEventListener("click", () => zoomSchematic(1 / 1.5));
$("sch-fit").addEventListener("click", fitSchematic);
attachAutocomplete(fromInput, "from");
attachAutocomplete(toInput, "to");
buildFilters();
panel.replaceChildren(intro());

// ---------------------------------------------------------------- boot

if (CONFIG.title) {
  document.title = CONFIG.title;
  renderBrand($("brand"), CONFIG.title);
}
// a tab, a bookmark or a print of UAT data must not pass for the published register
if (ENV.key !== "prod") document.title = `${document.title} (${ENV.label})`;
followSystemTheme();
const themeBtn = $("theme");
function syncThemeButton(): void {
  const dark = currentTheme() === "dark";
  themeBtn.setAttribute("aria-pressed", String(dark));
  themeBtn.title = dark ? t("theme.toLight") : t("theme.toDark");
}
themeBtn.addEventListener("click", () => setTheme(currentTheme() === "dark" ? "light" : "dark"));
$("help-btn").addEventListener("click", () => openHelp({ onDatasets: () => $("datasets-btn").click() }));
installLanguagePicker($("lang-select") as HTMLSelectElement);
onThemeChange(() => {
  syncThemeButton();
  paintMap();
  drive.repaint();
});
syncThemeButton();
const DISCLAIMER = resolveDisclaimer(CONFIG.disclaimer);
if (DISCLAIMER) installDisclaimer(DISCLAIMER);
if (CONFIG.privacy?.url) {
  const box = $("privacy");
  const link = box.querySelector("a")!;
  link.href = CONFIG.privacy.url;
  link.textContent = CONFIG.privacy.label || t("app.privacy");
  box.hidden = false;
}

/**
 * Network picker in the header, when there is more than one dataset: a filter on the map and the
 * search. Built again once the network index is there, which says where no route is possible.
 */
function buildDatasetPicker(): void {
  const select = $<HTMLSelectElement>("dataset");
  if (DATASETS.length < 2) return;
  select.replaceChildren();
  const all = document.createElement("option");
  all.value = "all";
  all.textContent = t("networks.all");
  all.selected = FILTER === undefined;
  select.append(all);
  for (const d of DATASETS) {
    const o = document.createElement("option");
    o.value = d.id;
    const r = readiness(d, routableCounts()[d.id]);
    o.textContent = r.level === "unusable" ? `${d.name} ⚠` : d.name;
    if (r.detail && r.level !== "ready") o.title = r.detail;
    o.selected = d.id === FILTER;
    select.append(o);
  }
  select.closest<HTMLElement>(".field")!.hidden = false;
  select.onchange = () => openDataset(select.value === "all" ? undefined : select.value);
}
buildDatasetPicker();

/**
 * The environment switch next to the brand, as in RINF Atlas, when the server has more than one
 * (PROD and UAT). Another environment is other data from the start, so switching reloads the app;
 * the route and the view stay, as operational points keep their codes in both.
 */
function buildEnvironmentSwitch(): void {
  document.body.dataset.env = ENV.key;
  if (ENVS.length < 2) return;
  const select = $<HTMLSelectElement>("env-select");
  select.replaceChildren(...ENVS.map((e) => Object.assign(document.createElement("option"), { value: e.key, textContent: e.label, title: describeEnvironment(e), selected: e === ENV })));
  select.title = describeEnvironment(ENV);
  select.closest<HTMLElement>(".env")!.hidden = false;
  select.onchange = () => {
    const url = new URL(location.href);
    if (select.value === ENVS[0]!.key) url.searchParams.delete("env");
    else url.searchParams.set("env", select.value);
    url.searchParams.delete("play");
    location.assign(url);
  };
}
buildEnvironmentSwitch();

/**
 * Limit the map and the search to one dataset (undefined: all). With an index this is a filter; a data
 * folder without one holds a single bundle, so another dataset means a reload.
 */
function openDataset(id: string | undefined): void {
  if (network?.fromBundle && id !== network.fromBundle) {
    const url = new URL(location.href);
    for (const k of ["from", "to", "via", "at", "play", "country"]) url.searchParams.delete(k);
    url.searchParams.set("dataset", id ?? "all");
    location.assign(url);
    return;
  }
  FILTER = id;
  $<HTMLSelectElement>("dataset").value = id ?? "all";
  applyFilter();
  if (network) searchIndex = buildSearchIndex(visibleOps(network, FILTER));
  // a selection outside the filter is dropped
  for (const role of ["from", "to"] as const) {
    const op = selection[role];
    if (op && FILTER && op.dataset !== FILTER) setEndpoint(role, undefined);
  }
  buildDatasetsButton();
  if (network && !(selection.from && selection.to)) fitNetwork();
  update();
}

/** The Datasets button: which RINF publication the shown network comes from, and how many datasets are on offer. */
function buildDatasetsButton(): void {
  const btn = $<HTMLButtonElement>("datasets-btn");
  const currentId = FILTER ?? (result?.datasets.length === 1 ? result.datasets[0] : undefined);
  const current = currentId ? CATALOGUE.datasets.find((d) => d.id === currentId) : undefined;
  const summary = datasetsSummary(CATALOGUE.datasets);
  if (!current && !summary.label) return;
  btn.replaceChildren();
  if (current) {
    btn.append(Object.assign(document.createElement("b"), { textContent: current.name }));
    btn.append(` RINF ${current.publishedAt ? fmtDate(current.publishedAt) : current.fetchedAt ? `fetched ${fmtDate(current.fetchedAt)}` : ""}`.trimEnd());
  } else {
    btn.append(Object.assign(document.createElement("b"), { textContent: t("networks.all") }));
    const latest = CATALOGUE.datasets.map((d) => d.publishedAt).filter((d): d is string => !!d).sort().at(-1);
    if (latest) btn.append(` ${t("networks.upTo", { date: fmtDate(latest) })}`);
  }
  if (summary.label && CATALOGUE.datasets.length > 1) {
    const badge = document.createElement("span");
    badge.className = `badge${summary.problems ? " warn" : summary.updating ? " updating" : ""}`;
    badge.textContent = summary.label;
    if (summary.updating) badge.title = tn("networks.updating", summary.updating);
    btn.append(" ", badge);
  }
  btn.hidden = false;
  // can Routebook route on the shown dataset, or on how many of them
  const routable = routableCounts();
  if (current) {
    const r = readiness(current, routable[current.id]);
    if (r.level === "unusable" || r.level === "limited") {
      const warn = document.createElement("span");
      warn.className = `badge ${r.level === "unusable" ? "warn" : "updating"}`;
      warn.textContent = r.level === "unusable" ? t("networks.cannotRoute") : t("networks.fewSignals");
      warn.title = r.detail ?? r.label;
      btn.append(" ", warn);
    }
  } else {
    const unusable = loadable(CATALOGUE.datasets).filter((d) => readiness(d, routable[d.id]).level === "unusable").length;
    if (unusable) {
      const warn = document.createElement("span");
      warn.className = "badge warn";
      warn.textContent = t("networks.cannotRouteCount", { count: unusable });
      warn.title = tn("networks.unusable", unusable);
      btn.append(" ", warn);
    }
  }
  btn.onclick = () => openDatasetsDialog(CATALOGUE, { ...(currentId ? { current: currentId } : {}), ...(network ? { borders: network.borders } : {}), routable, atlasUrl: CONFIG.atlasUrl, environment: ENV, onOpen: openDataset });
}

/** Operational points with a position on the track network, per dataset, from the network index. */
function routableCounts(): Record<string, number> {
  const out: Record<string, number> = {};
  if (!network) return out;
  for (const id of Object.keys(network.datasets)) out[id] = 0;
  for (const op of network.ops) if (op.routable) out[op.dataset] = (out[op.dataset] ?? 0) + 1;
  return out;
}

/**
 * The footer and the print: which RINF publication the route (or the chosen dataset) comes from, or,
 * with every network on the map, how many datasets there are and how current they are.
 */
function updateProvenance(dataset: string | string[] | undefined = FILTER): void {
  const ids = Array.isArray(dataset) ? dataset : dataset ? [dataset] : [];
  const lines = ids.map((id) => {
    const listed = CATALOGUE.datasets.find((d) => d.id === id);
    const loaded = engines.get(id)?.bundle.snapshot.meta;
    if (!listed && !loaded) return undefined;
    return {
      text: provenanceText({
        name: listed?.name ?? loaded?.name ?? loaded?.country ?? datasetName(id),
        ...(listed?.graphs ? { graphs: listed.graphs } : loaded?.provenance ? { graphs: loaded.provenance } : {}),
        ...(listed?.publishedAt ? { publishedAt: listed.publishedAt } : {}),
        ...(listed?.fetchedAt ?? loaded?.fetchedAt ? { fetchedAt: (listed?.fetchedAt ?? loaded?.fetchedAt)! } : {}),
        ...(listed?.status ? { status: listed.status } : {}),
        ...(listed?.latest ? { latest: listed.latest } : {}),
      }),
      imName: listed?.imName ?? loaded?.imName,
    };
  }).filter((l): l is { text: string; imName: string | undefined } => !!l);
  const envNote = ENV.key !== "prod" ? t("meta.acceptance", { env: ENV.label }) : "";
  if (lines.length) {
    // one line per dataset the route runs through, in travel order
    $("meta").textContent = envNote + lines.map((l) => l.text).join(" · ");
    const ims = [...new Set(lines.map((l) => l.imName).filter((n): n is string => !!n))];
    $("rinf-credit").textContent = rinfAttribution(credit(ims.length ? ims.join(", ") : undefined), { html: false });
  } else {
    const withData = DATASETS.length;
    const latest = CATALOGUE.datasets.map((d) => d.publishedAt).filter((d): d is string => !!d).sort().at(-1);
    $("meta").textContent = `${envNote}${tn("meta.datasets", withData)}${latest ? t("meta.publishedUpTo", { date: fmtDate(latest) }) : ""}${CATALOGUE.checkedAt ? t("meta.checked", { date: fmtDate(CATALOGUE.checkedAt, true) }) : ""}`;
    $("rinf-credit").textContent = rinfAttribution(credit(network ? imNamesOf(network) : undefined), { html: false });
  }
}

/** Show the whole network (the chosen dataset, or all of them) when there is no route. */
function fitNetwork(): void {
  const b = network && opsBounds(visibleOps(network, FILTER));
  if (!b) return;
  map.resize(); // the header may have changed height since the map was created (banner, picker)
  map.fitBounds(b, { padding: 30, duration: 0, maxZoom: 9 });
}

setState("loading", t("app.loading"));
const stylePromise = new Promise<void>((resolve) => {
  if (map.isStyleLoaded()) resolve();
  else map.once("style.load", () => resolve());
});

/** The network index, or, for a data folder without one, the one bundle it holds (the old single-dataset mode). */
async function loadIndexOrBundle(): Promise<Network> {
  const indexed = await loadNetwork(DATA, fetch, lang());
  if (indexed && indexed.ops.length) return indexed;
  // another environment has no bundle of its own to fall back on until its first sync is done
  if (ENV !== ENVS[0] && !DATASETS.length) throw new Error(t("app.noEnvData", { env: ENV.label, prod: ENVS[0]!.label }));
  const id = pickDataset(DATASETS, FILTER ?? params.get("dataset") ?? params.get("country"), CONFIG.defaultDataset);
  const bundle = await loadBundle(`${DATA}${id}`, fetch, lang());
  engines.set(id, { engine: new RouteEngine(bundle.snapshot, engineOpts(bundle)), bundle });
  FILTER = id;
  return networkFromBundle(id, bundle.snapshot);
}

Promise.all([loadIndexOrBundle(), stylePromise])
  .then(([net]) => {
    network = net;
    if (FILTER && !net.datasets[FILTER] && !net.fromBundle) FILTER = undefined;
    if (net.fromBundle) $<HTMLSelectElement>("dataset").value = net.fromBundle;
    searchIndex = buildSearchIndex(visibleOps(net, FILTER));
    addLayers(net);
    buildDatasetPicker();
    buildDatasetsButton();
    updateProvenance();
    const from = findByCode(net, params.get("from"), FILTER);
    const to = findByCode(net, params.get("to"), from?.dataset ?? FILTER);
    if (from) selection.from = from;
    if (to) selection.to = to;
    // the points a route given in the address must pass (a plan from RINF Routing): an unknown one is an error, not left out
    const viaCodes = (params.get("via") ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    const via = viaCodes.map((c) => findByCode(net, c, from?.dataset ?? FILTER));
    const unknown = viaCodes.filter((_, i) => !via[i]);
    if (from && to && via.length) selection.via = via.filter((op): op is IndexOp => !!op);
    if (from && to && unknown.length) selection.unknownVia = unknown;
    fromInput.value = from?.name ?? "";
    toInput.value = to?.name ?? "";
    setState("ready");
    if (!from || !to) fitNetwork();
    setView(view);
    update();
  })
  .catch((e: unknown) => setState("error", e instanceof Error ? e.message : String(e)));

// offline: the service worker of the build (not in the dev server, where it would cache stale modules)
if (import.meta.env.PROD && "serviceWorker" in navigator && CONFIG.offline !== false) {
  // main.ts awaits the configuration first, so the page may have loaded already
  const register = () => void navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE }).catch(() => undefined);
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register);
}
const offlineNote = () => document.body.classList.toggle("offline", !navigator.onLine);
window.addEventListener("online", offlineNote);
window.addEventListener("offline", offlineNote);
offlineNote();

// print the gap list expanded
window.addEventListener("beforeprint", () => document.querySelectorAll<HTMLDetailsElement>(".rb-gaps").forEach((d) => (d.open = true)));

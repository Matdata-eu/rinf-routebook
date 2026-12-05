import type { Platform, Servicing } from "@routebook/rinf-client";
import { PARAM_STATE_LABELS, paramOf, type ParamState } from "./params.js";
import type { ItemKind, Routebook, Stretch } from "./types.js";

/**
 * TSI OPE Appendix D2: the elements the infrastructure manager provides to the railway undertaking
 * for the route book (Reg. (EU) 2019/773 as amended by 2023/1693, Annex, 4.2.1.2.2 and Appendix D2).
 * Every row maps to RINF parameters; rows 3.1.5, 3.1.6, 3.2.6 and 3.2.8 are intentionally blank.
 */
export type D2Group = "general" | "map" | "lines" | "ops" | "lineGeneral" | "lineSpecific" | "energy" | "ccs" | "operating";

export const D2_GROUP_LABELS: Record<D2Group, string> = {
  general: "1 General information",
  map: "2.1 Map of the lines",
  lines: "2.2 Lines",
  ops: "2.3 Operational points",
  lineGeneral: "3.1 Line: general",
  lineSpecific: "3.2 Line: specific places",
  energy: "3.3 Energy",
  ccs: "3.4 Control-command and signalling",
  operating: "3.5 Operating rules",
};

/**
 * How Routebook fills a D2 element:
 * - route: always there once there is a route (the route itself, its sections of line)
 * - items: routebook items of these kinds
 * - opData: what the route's operational point items carry under data[field]
 * - params: section parameters of the tracks the route runs on (stretches)
 * - speed: the track's maximum permitted speed (stretches)
 * - later: RINF carries it, Routebook doesn't read it yet (the part of issue #16 that adds it)
 * - gap: RINF has no way to state it (see RINF_GAPS)
 */
export type D2Source =
  | { type: "route" }
  | { type: "items"; kinds: ItemKind[] }
  | { type: "opData"; field: "platforms" | "servicing" }
  | { type: "params"; keys: string[] }
  | { type: "speed" }
  | { type: "later"; part: number }
  | { type: "gap"; field: string };

export interface D2Element {
  /** D2 row number(s), e.g. "3.3.5 / 3.3.6"; a row Routebook covers in parts appears once per part */
  id: string;
  title: string;
  group: D2Group;
  source: D2Source;
  /** where the routebook shows it, or what is still missing about it */
  note?: string;
}

export const D2_ELEMENTS: D2Element[] = [
  { id: "1.1", title: "Infrastructure manager code", group: "general", source: { type: "params", keys: ["imCode"] } },
  { id: "2.1.1", title: "Sections of line", group: "map", source: { type: "route" }, note: "Map view" },
  { id: "2.1.2", title: "Operational points", group: "map", source: { type: "items", kinds: ["origin", "op", "destination"] }, note: "Map view and routebook list" },
  { id: "2.2.1.1", title: "Running lines (national line, track)", group: "lines", source: { type: "items", kinds: ["line"] } },
  { id: "2.2.1.1", title: "Normal running direction of the track", group: "lines", source: { type: "params", keys: ["trackDirection"] } },
  { id: "2.2.1.2 / 2.3.9", title: "Loops", group: "lines", source: { type: "gap", field: "loops" } },
  { id: "2.2.1.3", title: "Catch and trap points", group: "lines", source: { type: "gap", field: "derailers" } },
  { id: "2.2.1.4", title: "Sidings", group: "lines", source: { type: "route" }, note: "Schematic view (track type)" },
  { id: "2.2.2", title: "Principal locations", group: "lines", source: { type: "items", kinds: ["origin", "op", "destination"] } },
  { id: "2.2.3", title: "Fixed signals: location, type, name", group: "lines", source: { type: "items", kinds: ["signal"] } },
  { id: "2.3.1 / 2.3.2", title: "Operational point: unique id (UOPID) and type", group: "ops", source: { type: "items", kinds: ["origin", "op", "destination"] } },
  { id: "2.3.3", title: "Signals protecting danger points inside operational points", group: "ops", source: { type: "items", kinds: ["signal"] }, note: "With the distance to the danger point where RINF gives it" },
  { id: "2.3.4", title: "Tracks and switches", group: "ops", source: { type: "items", kinds: ["switch"] }, note: "Schematic view" },
  { id: "2.3.5 – 2.3.8", title: "Platforms: id, length, height, curvature", group: "ops", source: { type: "opData", field: "platforms" } },
  { id: "2.3.10", title: "Fixed servicing installations", group: "ops", source: { type: "opData", field: "servicing" } },
  { id: "3.1.1 / 3.1.2", title: "Section of line extremities", group: "lineGeneral", source: { type: "items", kinds: ["origin", "op", "destination"] } },
  { id: "3.1.3", title: "Lineside distance indications", group: "lineGeneral", source: { type: "items", kinds: ["kmPost"] }, note: "Positions only; frequency and appearance come later" },
  { id: "3.1.4", title: "Maximum permitted speed", group: "lineGeneral", source: { type: "speed" }, note: "Per track; RINF has no speed profile" },
  { id: "3.1.7", title: "GSM-R version", group: "lineGeneral", source: { type: "params", keys: ["gsmR"] } },
  { id: "3.1.7", title: "Optional GSM-R functions", group: "lineGeneral", source: { type: "later", part: 4 } },
  { id: "3.2.1 / 3.2.2", title: "Gradient profile and location", group: "lineSpecific", source: { type: "items", kinds: ["gradient"] }, note: "Approximate, read from the free-text profile" },
  { id: "3.2.3", title: "Tunnels: location, name, length", group: "lineSpecific", source: { type: "items", kinds: ["tunnel"] } },
  { id: "3.2.3", title: "Tunnels: walkways, evacuation points, safe areas, fire category, emergency plan", group: "lineSpecific", source: { type: "later", part: 4 } },
  { id: "3.2.4", title: "Non-stopping areas", group: "lineSpecific", source: { type: "later", part: 4 } },
  { id: "3.2.5", title: "Industrial risks", group: "lineSpecific", source: { type: "later", part: 4 } },
  { id: "3.2.7", title: "ETCS level, ETCS baseline, class B system", group: "lineSpecific", source: { type: "params", keys: ["etcsLevel", "etcsBaseline", "protectionLegacy"] } },
  { id: "3.2.7", title: "Operational regime", group: "lineSpecific", source: { type: "params", keys: ["operationalRegime"] } },
  { id: "3.3.1", title: "Energy supply system", group: "energy", source: { type: "params", keys: ["contactLine", "energySupply"] } },
  { id: "3.3.2", title: "Maximum train current", group: "energy", source: { type: "params", keys: ["maxTrainCurrent"] } },
  { id: "3.3.3 / 3.3.4", title: "Restrictions on power consumption and on the position of traction units", group: "energy", source: { type: "later", part: 4 } },
  { id: "3.3.5 / 3.3.6", title: "Neutral sections, areas to pass with lowered pantographs", group: "energy", source: { type: "items", kinds: ["separation"] } },
  { id: "3.3.7", title: "Permission for regenerative braking", group: "energy", source: { type: "params", keys: ["regenerativeBraking"] }, note: "The conditions document comes later" },
  { id: "3.3.8", title: "Maximum current at standstill per pantograph", group: "energy", source: { type: "params", keys: ["maxCurrentStandstill"] } },
  { id: "3.4.1", title: "Train protection for degraded situations (ETCS level, other systems)", group: "ccs", source: { type: "params", keys: ["etcsDegraded", "otherProtection"] } },
  { id: "3.4.2 / 3.4.3", title: "Boundaries between class B systems, and between ETCS and class B", group: "ccs", source: { type: "items", kinds: ["change"] }, note: "Special switch-over conditions come later" },
  { id: "3.4.4", title: "Other radio systems", group: "ccs", source: { type: "params", keys: ["legacyRadio"] } },
  { id: "3.4.4", title: "Radio network ids and switch-over instructions", group: "ccs", source: { type: "later", part: 4 } },
  { id: "3.4.5 / 3.4.6", title: "Use of eddy current and magnetic brakes", group: "ccs", source: { type: "params", keys: ["eddyCurrentBraking", "magneticBraking"] }, note: "The conditions documents come later" },
  { id: "3.4.7", title: "RBC ids, phone numbers and areas", group: "ccs", source: { type: "later", part: 4 } },
  { id: "3.4.8 / 3.4.9", title: "ATO grade of automation, system version, communication system", group: "ccs", source: { type: "params", keys: ["atoGrade", "atoVersion", "atoComm"] } },
  { id: "3.4.10", title: "Big metal masses", group: "ccs", source: { type: "params", keys: ["bigMetalMass"] } },
  { id: "3.4.11", title: "Train integrity confirmed by on-board", group: "ccs", source: { type: "params", keys: ["trainIntegrity"] } },
  { id: "3.5.1", title: "Operating language", group: "operating", source: { type: "params", keys: ["operatingLanguage"] } },
];

/**
 * An element's state on one route:
 * - shown: in the routebook; for section parameters, declared (a value or "not applicable") on all of the route
 * - partly: section parameter with a value on part of the route, missing on the rest
 * - notApplicable, notYetAvailable, notPublished: what the IM declares where there is no value (as for section parameters)
 * - none: Routebook reads it, and RINF lists none on this route
 * - later: RINF carries it, Routebook doesn't show it yet
 * - notInRinf: RINF has no way to state it
 */
export type D2State = "shown" | "partly" | "notApplicable" | "notYetAvailable" | "notPublished" | "none" | "later" | "notInRinf";

export const D2_STATE_LABELS: Record<D2State, string> = {
  shown: "Shown",
  partly: "Partly published",
  notApplicable: PARAM_STATE_LABELS.notApplicable,
  notYetAvailable: PARAM_STATE_LABELS.notYetAvailable,
  notPublished: PARAM_STATE_LABELS.notPublished,
  none: "None on this route",
  later: "Not in Routebook yet",
  notInRinf: "Not in RINF",
};

export interface D2Row extends D2Element {
  state: D2State;
  /** section parameters: share of the route length (0..1) per state, over all the element's parameters */
  shares?: Record<ParamState, number>;
}

/** Share of the route at which "value" + "not applicable" counts as declared everywhere; short stretches off the RINF tracks don't count against it. */
const DECLARED = 0.95;

function emptyShares(): Record<ParamState, number> {
  return { value: 0, notApplicable: 0, notYetAvailable: 0, notPublished: 0, noTrack: 0 };
}

/** Shares of the route length per state, averaged over the given readers (one per parameter). */
function sharesOf(rb: Pick<Routebook, "stretches" | "length">, readers: Array<(s: Stretch) => ParamState>): Record<ParamState, number> {
  const shares = emptyShares();
  const total = (rb.length || 1) * readers.length;
  for (const read of readers) for (const s of rb.stretches ?? []) shares[read(s)] += (s.end - s.start) / total;
  return shares;
}

function stateOfShares(shares: Record<ParamState, number>): D2State {
  if (shares.value > 0) return shares.value + shares.notApplicable >= DECLARED ? "shown" : "partly";
  if (shares.notApplicable >= DECLARED) return "notApplicable";
  // no value anywhere: the declaration that covers most of the route
  const order: Array<"notApplicable" | "notYetAvailable" | "notPublished"> = ["notYetAvailable", "notApplicable", "notPublished"];
  return order.reduce((best, st) => (shares[st] > shares[best] ? st : best), "notPublished" as "notApplicable" | "notYetAvailable" | "notPublished");
}

/** Every D2 element with its state on this route. */
export function d2Contents(rb: Pick<Routebook, "items" | "stretches" | "length">): D2Row[] {
  const kinds = new Set(rb.items.map((i) => i.kind));
  const hasStretches = (rb.stretches?.length ?? 0) > 0;
  return D2_ELEMENTS.map((e): D2Row => {
    const src = e.source;
    switch (src.type) {
      case "route":
        return { ...e, state: "shown" };
      case "items":
        return { ...e, state: src.kinds.some((k) => kinds.has(k)) ? "shown" : "none" };
      case "opData":
        return { ...e, state: rb.items.some((i) => (i.kind === "op" || i.kind === "origin" || i.kind === "destination") && Array.isArray(i.data?.[src.field]) && (i.data![src.field] as unknown[]).length > 0) ? "shown" : "none" };
      case "later":
        return { ...e, state: "later" };
      case "gap":
        return { ...e, state: "notInRinf" };
      case "speed":
      case "params": {
        // bundles fetched before Routebook read section parameters have no stretches
        if (!hasStretches) return { ...e, state: "later" };
        const readers = src.type === "speed"
          ? [(s: Stretch): ParamState => (s.speed !== undefined ? "value" : s.track ? paramOf(s, "speed").state : "noTrack")]
          : src.keys.map((k) => (s: Stretch): ParamState => paramOf(s, k).state);
        const shares = sharesOf(rb, readers);
        return { ...e, state: stateOfShares(shares), shares };
      }
    }
  });
}

export const SERVICING_LABELS: Record<Servicing, string> = {
  toiletDischarge: "toilet discharge",
  externalCleaning: "external cleaning",
  waterRestocking: "water",
  refuelling: "refuelling",
  sandRestocking: "sand",
  electricShoreSupply: "shore supply",
};

/** "Spor 4: 216 m, 550 mm, curved" (TSI OPE D2 2.3.5 to 2.3.8). */
export function platformText(p: Omit<Platform, "areas">): string {
  const facts = [p.length !== undefined ? `${Math.round(p.length)} m` : undefined, p.height, p.curved ? "curved" : undefined].filter(Boolean);
  const name = p.label ?? p.ident ?? "Platform";
  return facts.length ? `${name}: ${facts.join(", ")}` : name;
}

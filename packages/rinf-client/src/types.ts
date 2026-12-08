/**
 * Snapshot model: a compact, JSON-serialisable projection of the RINF knowledge
 * graph for one country graph. All ids are the original RINF IRIs.
 * Offsets are metres from the origin of a micro LinearElement; `km` values are
 * line kilometres (LRS) with the offset from the km post already applied.
 */

/** Position on the micro topology. */
export interface TopoPosition {
  ne: string;
  offset: number;
}

/** Linear (km) position. `lrs` is the RINF LinearPositioningSystem / LRS id when known. */
export interface KmPosition {
  km: number;
  lrs?: string;
}

/** Interval on one micro element, e.g. the part of an OP area on that element. */
export interface TopoInterval {
  ne: string;
  start: number;
  end: number;
}

export interface OperationalPoint {
  id: string;
  uopid: string;
  name: string;
  /** SKOS concept IRI of era:opType. */
  type?: string;
  lon?: number;
  lat?: number;
  /** Centre point(s) of the OP, one per track (era:NetPointReference). */
  points: Array<TopoPosition & Partial<KmPosition>>;
  /** OP area on the micro topology (era:NetAreaReference). */
  areas: TopoInterval[];
  /** era:opName per language tag ("" for an untagged name), when RINF tags it. */
  names?: Record<string, string>;
  /** Language of `name`, after localizeSnapshot picked it; absent when unknown. */
  nameLang?: string;
}

/** Fixed installations for servicing trains on a siding (RINF 1.2.2.0.4). */
export type Servicing = "toiletDischarge" | "externalCleaning" | "waterRestocking" | "refuelling" | "sandRestocking" | "electricShoreSupply";

/** A platform edge along a running track (era:PlatformEdge, TSI OPE D2 2.3.5 to 2.3.8). */
export interface Platform {
  id: string;
  label?: string;
  /** era:platformId */
  ident?: string;
  /** usable length, metres (era:lengthOfPlatform) */
  length?: number;
  /** era:platformHeight, as RINF labels it (e.g. "550 mm") */
  height?: string;
  /** era:hasPlatformCurvature */
  curved?: boolean;
  /** where it lies on the micro topology (its net reference) */
  areas?: TopoInterval[];
}

export interface Line {
  id: string;
  /** e.g. "B20-Drammensbanen" */
  label: string;
}

export interface SectionOfLine {
  id: string;
  label?: string;
  opStart: string;
  opEnd: string;
  line?: string;
  /** km */
  length?: number;
  wkt?: string;
}

export interface NetElement {
  id: string;
  length: number;
}

export interface NetRelation {
  a: string;
  b: string;
  /** true when the relation is at the origin (offset 0) of element A. */
  aAtOrigin: boolean;
  bAtOrigin: boolean;
  /** false for navigability None (e.g. switch leg-to-leg). */
  navigable: boolean;
  /** Navigability AB or BA: travel only from A to B, or only from B to A. Absent: both ways (Both). */
  direction?: "AB" | "BA";
}

export interface Topology {
  netElements: NetElement[];
  netRelations: NetRelation[];
}

export type TrackKind = "running" | "siding";

export interface Track {
  id: string;
  kind: TrackKind;
  label?: string;
  /** era:maximumPermittedSpeed, km/h, one value for the whole track. */
  speed?: number;
  /** Raw era:gradientProfile string, e.g. "-9.0(+110.998), -4.7(+111.045)". */
  gradientProfile?: string;
  elements: string[];
  /** SoL or OP ids (era:isPartOf). */
  partOf: string[];
  /**
   * Section parameters a driver needs (energy, train protection, radio, gauge), keyed by Routebook's
   * parameter name (TRACK_PARAM_KEYS): the value as RINF labels it, several values joined by ", ".
   */
  params?: Record<string, string>;
  /** The code list concepts (SKOS IRIs) behind a parameter's value, by key: localizeSnapshot reads their labels in the user's language. */
  paramConcepts?: Record<string, string[]>;
  /** The published (English) text of the parameters localizeSnapshot shows in another language, by key: for code that reads a value. */
  paramsEn?: Record<string, string>;
  /** Parameters the IM declares not applicable here (era:notApplicable), by the same keys. */
  notApplicable?: string[];
  /** Parameters the IM declares not yet available (era:notYetAvailable), by the same keys. */
  notYetAvailable?: string[];
  /** Phase and system separations on the track, placed by line km. */
  separations?: Separation[];
  /** Platform edges along the track. */
  platforms?: Platform[];
  /** Sidings: the fixed servicing installations the IM says exist (TSI OPE D2 2.3.10). */
  servicing?: Servicing[];
}

/** A phase separation (era:PhaseInfo) or system separation (era:SystemSeparationInfo) on a track. */
export interface Separation {
  id: string;
  kind: "phase" | "system";
  /** line km where it starts, as the IM gives it */
  km?: number;
  /** metres */
  length?: number;
  pantographLowered?: boolean;
  switchOffBreaker?: boolean;
  changeSupplySystem?: boolean;
}

export type FeatureKind = "signal" | "switch" | "kmPost" | "levelCrossing";
/** era:appliesToDirection relative to the element: normal = origin -> end. */
export type Direction = "normal" | "opposite" | "both";

export interface PointFeature extends TopoPosition, Partial<KmPosition> {
  id: string;
  kind: FeatureKind;
  label?: string;
  /** SKOS concept IRI of era:signalType. */
  signalType?: string;
  direction?: Direction;
  /** signals: metres to the danger point the signal protects (era:relativeDistanceDangerPoint) */
  dangerPoint?: number;
}

export interface Tunnel {
  id: string;
  ident?: string;
  label?: string;
  /** metres */
  length?: number;
  start: TopoPosition & Partial<KmPosition>;
  end: TopoPosition & Partial<KmPosition>;
  /** Elements covered by the tunnel (all tracks), from its era:NetAreaReference. */
  areas: TopoInterval[];
  /** Safety details (TSI OPE D2 3.2.3), as for section parameters: yes/no as "Yes"/"No", documents as "name <url>". */
  details?: Partial<Record<TunnelDetail, string>>;
}

export type TunnelDetail = "walkway" | "evacuationPoints" | "emergencyPlan" | "fireCategory" | "nationalFireCategory" | "doc";

export interface SnapshotMeta {
  endpoint: string;
  /** Primary named graph. */
  graph: string;
  /** All named graphs of the dataset, when more than one. */
  graphs?: string[];
  /** Dataset id (historically the country code), e.g. "NOR". */
  country: string;
  /** Display name of the dataset, e.g. "Norway". */
  name?: string;
  /** Infrastructure manager(s) that provide the data, for the attribution. */
  imName?: string;
  fetchedAt: string;
  counts: Record<string, number>;
  /** What ERA published for each named graph of the dataset (see era.ts), when it could be read. */
  provenance?: GraphProvenance[];
  /** When ERA was last asked about the dataset (the explorer and the graph sizes). */
  checkedAt?: string;
  /** ERA ontology version the data was published with, when the ontology graph says so. */
  ontologyVersion?: string;
  /**
   * Version of the queries and the parsing the data was fetched with (FETCH_VERSION); absent: 1.
   * The sync fetches a dataset again when it is older than the running code.
   */
  fetchVersion?: number;
}

/** One named graph of a dataset as ERA publishes it: the IM's upload behind the data. */
export interface GraphProvenance {
  graph: string;
  /** IM organisation code: the last part of the graph IRI. */
  imCode: string;
  imName?: string;
  /** Country code as the dataset explorer reports it. */
  country?: string;
  /** ERA dataset id and file name of the upload. */
  datasetId?: string;
  fileName?: string;
  /** ISO 8601 publication date. */
  publishedAt?: string;
  triples?: number;
  /** `dataset id | publication date | triple count`, changes when ERA publishes new data. */
  fingerprint?: string;
}

export interface Snapshot {
  meta: SnapshotMeta;
  ops: OperationalPoint[];
  lines: Line[];
  sols: SectionOfLine[];
  topology: Topology;
  tracks: Track[];
  features: PointFeature[];
  tunnels: Tunnel[];
  /** Micro element geometry: [lon, lat] vertices from origin to end. */
  geometry: Record<string, Array<[number, number]>>;
  /** skos:prefLabel per language of the code list concepts the dataset uses: [concept IRI, { lang: label }]. */
  labels?: Array<[string, Record<string, string>]>;
}

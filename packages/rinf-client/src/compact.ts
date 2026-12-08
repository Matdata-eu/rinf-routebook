/**
 * Browser-safe helpers to shrink a snapshot for the web app (no Node imports).
 *
 * - IRIs: frequent namespace prefixes are replaced by short tokens ("~0/", "~1/", ...).
 * - Geometry: vertices are simplified (Douglas-Peucker) and rounded.
 *
 * The web bundle has the same parts as a snapshot plus `prefixes` in `meta`.
 */
import type { Snapshot, SnapshotMeta } from "./types.js";

export { pickLang, pickName, localizeSnapshot } from "./localize.js";

export const WEB_PARTS = ["meta", "ops", "lines", "sols", "topology", "tracks", "features", "tunnels", "geometry"] as const;
/** Parts a bundle may lack (written by older versions): the app loads them when they are there. */
export const OPTIONAL_WEB_PARTS = ["labels"] as const;
export type WebPart = (typeof WEB_PARTS)[number];

export interface WebBundleMeta extends SnapshotMeta {
  /** token -> IRI prefix */
  prefixes: Record<string, string>;
  /** the optional parts this bundle has (OPTIONAL_WEB_PARTS); older bundles have none and lack the field */
  optionalParts?: Array<(typeof OPTIONAL_WEB_PARTS)[number]>;
}

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function walk(v: Json, fn: (s: string) => string): Json {
  if (typeof v === "string") return fn(v);
  if (Array.isArray(v)) return v.map((x) => walk(x, fn));
  if (v && typeof v === "object") {
    const out: { [k: string]: Json } = {};
    for (const [k, x] of Object.entries(v)) out[fn(k)] = walk(x, fn);
    return out;
  }
  return v;
}

function collectPrefixes(snapshot: Snapshot, max = 8): string[] {
  const counts = new Map<string, number>();
  walk(snapshot as unknown as Json, (s) => {
    if (s.startsWith("http://") || s.startsWith("https://")) {
      const p = s.slice(0, s.lastIndexOf("/") + 1);
      counts.set(p, (counts.get(p) ?? 0) + 1);
    }
    return s;
  });
  return [...counts]
    .filter(([, n]) => n >= 50)
    .sort((a, b) => b[1] * b[0].length - a[1] * a[0].length)
    .slice(0, max)
    .map(([p]) => p)
    .sort((a, b) => b.length - a.length); // longest first when compacting
}

/** Perpendicular-distance Douglas-Peucker on lon/lat (tolerance in degrees). */
export function simplifyLine(coords: Array<[number, number]>, tolerance: number): Array<[number, number]> {
  if (coords.length <= 2) return coords;
  const keep = new Uint8Array(coords.length);
  keep[0] = keep[coords.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, coords.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = coords[a]!, [bx, by] = coords[b]!;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let maxD = -1, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = coords[i]!;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tolerance) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return coords.filter((_, i) => keep[i]);
}

const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** Replace IRI prefixes in every string of a JSON value by their tokens. */
export function compactIris<T>(value: T, prefixes: Record<string, string>): T {
  const entries = Object.entries(prefixes);
  return walk(value as unknown as Json, (s) => {
    for (const [token, p] of entries) if (s.startsWith(p)) return token + s.slice(p.length);
    return s;
  }) as unknown as T;
}

/** Inverse of compactIris. */
export function expandIris<T>(value: T, prefixes: Record<string, string>): T {
  const tokens = Object.entries(prefixes);
  return walk(value as unknown as Json, (s) => {
    if (s.charCodeAt(0) !== 126 /* ~ */) return s;
    for (const [token, p] of tokens) if (s.startsWith(token)) return p + s.slice(token.length);
    return s;
  }) as unknown as T;
}

/**
 * Snapshot -> web bundle parts (JSON-ready). `extras` are additional parts
 * (e.g. derived data such as the switch classification), compacted with the
 * same prefixes.
 */
export function toWebBundle(
  snapshot: Snapshot,
  opts: { tolerance?: number; extras?: Record<string, unknown> } = {},
): Record<WebPart, unknown> & Record<string, unknown> {
  const prefixList = collectPrefixes(snapshot);
  const prefixes: Record<string, string> = {};
  prefixList.forEach((p, i) => (prefixes[`~${i}/`] = p));
  const compact = (s: string) => {
    for (const [token, p] of Object.entries(prefixes)) if (s.startsWith(p)) return token + s.slice(p.length);
    return s;
  };
  const tol = opts.tolerance ?? 1e-5; // ~1 m
  const geometry: Record<string, Array<[number, number]>> = {};
  for (const [id, coords] of Object.entries(snapshot.geometry ?? {})) {
    geometry[id] = simplifyLine(coords, tol).map(([x, y]) => [r5(x), r5(y)]);
  }
  const out = {} as Record<WebPart, unknown> & Record<string, unknown>;
  for (const part of WEB_PARTS) {
    const value = part === "geometry" ? geometry : snapshot[part];
    out[part] = walk(value as unknown as Json, compact);
  }
  if (snapshot.labels?.length) out.labels = walk(snapshot.labels as unknown as Json, compact);
  const optionalParts = OPTIONAL_WEB_PARTS.filter((part) => out[part] !== undefined);
  out.meta = { ...(out.meta as object), prefixes, ...(optionalParts.length ? { optionalParts } : {}) } satisfies Partial<WebBundleMeta>;
  const extras: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(opts.extras ?? {})) extras[name] = compactIris(value, prefixes);
  return { ...out, ...extras };
}

/** Web bundle parts -> snapshot (IRIs restored). */
export function fromWebBundle(parts: Record<WebPart, unknown> & Partial<Record<(typeof OPTIONAL_WEB_PARTS)[number], unknown>>): Snapshot {
  const prefixes = (parts.meta as WebBundleMeta).prefixes ?? {};
  const out = {} as Record<string, unknown>;
  for (const part of WEB_PARTS) out[part] = part === "meta" ? parts.meta : expandIris(parts[part], prefixes);
  for (const part of OPTIONAL_WEB_PARTS) if (parts[part] !== undefined) out[part] = expandIris(parts[part], prefixes);
  return out as unknown as Snapshot;
}

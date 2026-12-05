import type { Topology, TopoInterval } from "@routebook/rinf-client";
import { lengthCostModel, type CostModel } from "./cost.js";
import { MinHeap } from "./heap.js";

/** End of an element: 0 = origin (offset 0), 1 = end (offset = length). */
export type Side = 0 | 1;

/** One traversed piece of a micro element, in travel order. */
export interface RouteStep {
  ne: string;
  /** true when travelling from origin towards the end (increasing offset). */
  forward: boolean;
  /** offset where the route enters this element (m). */
  from: number;
  /** offset where the route leaves this element (m). */
  to: number;
  /** distance from the start of the route to `from` (m). */
  startDistance: number;
}

export interface Route {
  steps: RouteStep[];
  /** physical length (m) */
  length: number;
  /** cost according to the cost model used */
  cost: number;
  costModel: string;
}

export interface RouteOptions {
  costModel?: CostModel;
  /**
   * Only leave the start in this direction (true: towards the element's end, increasing offset):
   * how a route continues from a via point, where the train arrived going one way and cannot turn.
   */
  startForward?: boolean;
}

type StateKey = string; // `${ne}|${side}`
interface Prev {
  prev: StateKey | null;
  /** offset at which the first element was entered (start states only). */
  startOffset?: number;
}
interface Arrival {
  /** state we were in before entering the target element; null = target on a start element */
  prev: StateKey | null;
  ne: string;
  enterOffset: number;
  targetOffset: number;
}

const key = (ne: string, side: Side): StateKey => `${ne}|${side}`;
const parseKey = (k: StateKey): [string, Side] => {
  const i = k.lastIndexOf("|");
  return [k.slice(0, i), Number(k.slice(i + 1)) as Side];
};

/**
 * Routing graph on the micro topology. A state is "standing at one end of an
 * element". Travelling along an element costs its length times the cost
 * factor; a navigable NetRelation connects element ends at zero cost, both
 * ways (navigability Both) or one way (AB, BA). Relations with navigability
 * None (switch leg-to-leg) are skipped, which prevents U-turns through switches.
 */
export class RoutingGraph {
  readonly lengths = new Map<string, number>();
  private readonly links = new Map<StateKey, Array<[string, Side]>>();

  constructor(topology: Topology) {
    for (const ne of topology.netElements) this.lengths.set(ne.id, ne.length);
    for (const r of topology.netRelations) {
      if (!r.navigable || !this.lengths.has(r.a) || !this.lengths.has(r.b)) continue;
      const sa: Side = r.aAtOrigin ? 0 : 1;
      const sb: Side = r.bAtOrigin ? 0 : 1;
      if (r.direction !== "BA") this.link(key(r.a, sa), [r.b, sb]);
      if (r.direction !== "AB") this.link(key(r.b, sb), [r.a, sa]);
    }
  }

  private link(from: StateKey, to: [string, Side]): void {
    const l = this.links.get(from);
    if (l) l.push(to);
    else this.links.set(from, [to]);
  }

  /** Connected components (navigable relations only), largest first; each is a list of element ids. */
  components(): string[][] {
    const parent = new Map<string, string>();
    for (const id of this.lengths.keys()) parent.set(id, id);
    const find = (x: string): string => {
      let r = x;
      while (parent.get(r) !== r) r = parent.get(r)!;
      while (parent.get(x) !== r) {
        const n = parent.get(x)!;
        parent.set(x, r);
        x = n;
      }
      return r;
    };
    for (const [k, list] of this.links) {
      const [ne] = parseKey(k);
      for (const [ne2] of list) parent.set(find(ne), find(ne2));
    }
    const groups = new Map<string, string[]>();
    for (const id of this.lengths.keys()) {
      const r = find(id);
      const g = groups.get(r);
      if (g) g.push(id);
      else groups.set(r, [id]);
    }
    return [...groups.values()].sort((a, b) => b.length - a.length);
  }

  /**
   * Where a route is not one continuous movement over the topology: the indexes of the steps that
   * do not start where the step before them left off (the previous step must leave its element at
   * an end, and a navigable relation must lead from that end to the end this step enters at).
   * Empty for a continuous route.
   */
  breaks(route: Pick<Route, "steps">): number[] {
    const out: number[] = [];
    const eps = 1e-3;
    route.steps.forEach((s, i) => {
      if (i === 0) return;
      const p = route.steps[i - 1]!;
      const pLen = this.lengths.get(p.ne), len = this.lengths.get(s.ne);
      if (pLen === undefined || len === undefined) return out.push(i);
      // an offset names both ends of an element shorter than eps, so each end it can be is tried
      const ends = (offset: number, length: number): Side[] =>
        ([[0, 0], [1, length]] as const).filter(([, at]) => Math.abs(offset - at) < eps).map(([side]) => side);
      const entries = ends(s.from, len);
      const linked = ends(p.to, pLen).some((exit) =>
        (this.links.get(key(p.ne, exit)) ?? []).some(([ne, side]) => ne === s.ne && entries.includes(side)));
      const contiguous = Math.abs(p.startDistance + Math.abs(p.to - p.from) - s.startDistance) < eps;
      if (!linked || !contiguous) out.push(i);
    });
    return out;
  }

  /**
   * Shortest route from any interval in `from` to any interval in `to`.
   * Intervals may be points (start === end). The route leaves the start
   * interval at the edge facing the direction of travel and stops at the
   * nearest edge of the target interval.
   */
  route(from: TopoInterval[], to: TopoInterval[], opts: RouteOptions = {}): Route | null {
    const cm = opts.costModel ?? lengthCostModel;
    const targets = new Map<string, TopoInterval[]>();
    for (const t of to) {
      if (!this.lengths.has(t.ne)) continue;
      const l = targets.get(t.ne);
      if (l) l.push(t);
      else targets.set(t.ne, [t]);
    }
    if (targets.size === 0) return null;

    const cost = new Map<StateKey, number>();
    const phys = new Map<StateKey, number>();
    const prev = new Map<StateKey, Prev>();
    const heap = new MinHeap<StateKey>();
    // held in an object so TypeScript does not narrow it to null across the closure
    const found: { best: { cost: number; phys: number; arrival: Arrival } | null } = { best: null };

    const offer = (c: number, p: number, arrival: Arrival) => {
      if (!found.best || c < found.best.cost) found.best = { cost: c, phys: p, arrival };
    };

    for (const s of from) {
      const len = this.lengths.get(s.ne);
      if (len === undefined) continue;
      const f = cm.factor(s.ne);
      const lo = Math.max(0, Math.min(s.start, s.end));
      const hi = Math.min(len, Math.max(s.start, s.end));
      const fwd = opts.startForward;
      // target on the same element as the start
      for (const t of targets.get(s.ne) ?? []) {
        const tlo = Math.min(t.start, t.end), thi = Math.max(t.start, t.end);
        if (tlo >= hi) {
          if (fwd !== false) offer((tlo - hi) * f, tlo - hi, { prev: null, ne: s.ne, enterOffset: hi, targetOffset: tlo });
        } else if (thi <= lo) {
          if (fwd !== true) offer((lo - thi) * f, lo - thi, { prev: null, ne: s.ne, enterOffset: lo, targetOffset: thi });
        } else offer(0, 0, { prev: null, ne: s.ne, enterOffset: Math.max(lo, tlo), targetOffset: Math.max(lo, tlo) });
      }
      for (const [side, d, startOffset] of [[1, len - hi, hi], [0, lo, lo]] as const) {
        if (fwd !== undefined && fwd !== (side === 1)) continue;
        const k = key(s.ne, side);
        const c = d * f;
        if (c < (cost.get(k) ?? Infinity)) {
          cost.set(k, c);
          phys.set(k, d);
          prev.set(k, { prev: null, startOffset });
          heap.push(c, k);
        }
      }
    }

    while (heap.size > 0) {
      const [c, k] = heap.pop()!;
      if (c > (cost.get(k) ?? Infinity)) continue;
      if (found.best && c >= found.best.cost) break;
      const p = phys.get(k)!;
      for (const [ne2, s2] of this.links.get(k) ?? []) {
        const len2 = this.lengths.get(ne2)!;
        const f2 = cm.factor(ne2);
        const enterOffset = s2 === 0 ? 0 : len2;
        for (const t of targets.get(ne2) ?? []) {
          const tlo = Math.min(t.start, t.end), thi = Math.max(t.start, t.end);
          const targetOffset = s2 === 0 ? tlo : thi;
          const d = Math.abs(targetOffset - enterOffset);
          offer(c + d * f2, p + d, { prev: k, ne: ne2, enterOffset, targetOffset });
        }
        const k2 = key(ne2, s2 === 0 ? 1 : 0);
        const c2 = c + len2 * f2;
        if (c2 < (cost.get(k2) ?? Infinity)) {
          cost.set(k2, c2);
          phys.set(k2, p + len2);
          prev.set(k2, { prev: k });
          heap.push(c2, k2);
        }
      }
    }

    const best = found.best;
    if (!best) return null;
    const { arrival } = best;
    const chain: StateKey[] = [];
    for (let k: StateKey | null = arrival.prev; k !== null; k = prev.get(k)!.prev) chain.unshift(k);

    const steps: RouteStep[] = [];
    let dist = 0;
    for (const k of chain) {
      const [ne, side] = parseKey(k);
      const len = this.lengths.get(ne)!;
      const info = prev.get(k)!;
      const forward = side === 1;
      const fromOff = info.prev === null ? info.startOffset! : forward ? 0 : len;
      const toOff = forward ? len : 0;
      steps.push({ ne, forward, from: fromOff, to: toOff, startDistance: dist });
      dist += Math.abs(toOff - fromOff);
    }
    steps.push({
      ne: arrival.ne,
      forward: arrival.targetOffset >= arrival.enterOffset,
      from: arrival.enterOffset,
      to: arrival.targetOffset,
      startDistance: dist,
    });
    dist += Math.abs(arrival.targetOffset - arrival.enterOffset);
    return { steps, length: dist, cost: best.cost, costModel: cm.name };
  }

  /**
   * A route through `stops` in order (the first is the start, the last the target, each one a set
   * of intervals such as an operational point's): one leg per pair, each leg leaving where the one
   * before arrived and in the direction it arrived, so the train never turns at a via point. On
   * failure, the index of the leg that found no route (0 = from the first stop to the second).
   */
  routeVia(stops: TopoInterval[][], opts: RouteOptions = {}): { route: Route } | { leg: number } {
    let start = stops[0] ?? [];
    let forward: boolean | undefined;
    const steps: RouteStep[] = [];
    let length = 0, cost = 0, model = (opts.costModel ?? lengthCostModel).name;
    for (let i = 1; i < stops.length; i++) {
      const leg = this.route(start, stops[i]!, { ...opts, ...(forward !== undefined ? { startForward: forward } : {}) });
      if (!leg) return { leg: i - 1 };
      model = leg.costModel;
      cost += leg.cost;
      for (const s of leg.steps) {
        const last = steps.at(-1);
        // the leg starts where the last one stopped: one step on that element, not two
        if (last && last.ne === s.ne && Math.abs(last.to - s.from) < 1e-6 && (s.from === s.to || last.from === last.to || last.forward === s.forward)) {
          const from = last.from;
          steps[steps.length - 1] = { ...last, to: s.to, forward: from === s.to ? last.forward : s.to > from };
        } else steps.push({ ...s, startDistance: length });
        const piece = Math.abs(s.to - s.from);
        length += piece;
      }
      const end = steps.at(-1)!;
      forward = this.travelsForward(end, steps.at(-2));
      start = [{ ne: end.ne, start: end.to, end: end.to }];
    }
    return { route: { steps, length, cost, costModel: model } };
  }

  /** The direction a step travels in, also for a step of no length (it entered at an end, or goes on as the step before it). */
  private travelsForward(step: RouteStep, before?: RouteStep): boolean | undefined {
    if (step.from !== step.to) return step.to > step.from;
    const len = this.lengths.get(step.ne) ?? 0;
    if (before) {
      if (step.from < 1e-3) return true;
      if (Math.abs(step.from - len) < 1e-3) return false;
    }
    return undefined;
  }
}

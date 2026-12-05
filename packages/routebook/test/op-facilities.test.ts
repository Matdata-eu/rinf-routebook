import { describe, expect, it } from "vitest";
import type { OperationalPoint } from "@routebook/rinf-client";
import { RoutingGraph } from "@routebook/routing";
import { RoutebookIndex, buildRoutebook, d2Contents, platformText, type RoutebookData } from "@routebook/routebook";

const op = (id: string, ne: string, start: number, end: number): OperationalPoint => ({ id, uopid: id.toUpperCase(), name: id, points: [], areas: [{ ne, start, end }] });

// A (1000 m) - B (1000 m) - C (1000 m); a station "mid" around the A/B joint with a siding S
const topology = {
  netElements: [{ id: "A", length: 1000 }, { id: "B", length: 1000 }, { id: "C", length: 1000 }, { id: "S", length: 300 }],
  netRelations: [
    { a: "A", b: "B", aAtOrigin: false, bAtOrigin: true, navigable: true },
    { a: "B", b: "C", aAtOrigin: false, bAtOrigin: true, navigable: true },
  ],
};
const from = op("start", "A", 0, 0), to = op("end", "C", 1000, 1000);
const mid: OperationalPoint = { id: "mid", uopid: "MID", name: "Mid", points: [], areas: [{ ne: "A", start: 800, end: 1000 }, { ne: "B", start: 0, end: 300 }, { ne: "S", start: 0, end: 300 }] };
const p1 = { id: "pe1", label: "Spor 1", length: 220, height: "550 mm", areas: [{ ne: "B", start: 20, end: 240 }] };
const far = { id: "pe9", label: "Far away", length: 100, areas: [{ ne: "Z", start: 0, end: 100 }] };
const data: RoutebookData = {
  ops: [from, mid, to],
  lines: [],
  sols: [],
  tracks: [
    { id: "T1", kind: "running", elements: ["A"], partOf: [] },
    { id: "T2", kind: "running", elements: ["B"], partOf: [], platforms: [p1, far] },
    { id: "T3", kind: "running", elements: ["C"], partOf: [] },
    { id: "S1", kind: "siding", elements: ["S"], partOf: [], servicing: ["refuelling", "waterRestocking"] },
  ],
  features: [{ id: "sig", kind: "signal", ne: "B", offset: 500, label: "N1", dangerPoint: 120 }],
  tunnels: [],
};

describe("operational point facilities (TSI OPE D2 2.3)", () => {
  const route = new RoutingGraph(topology).route(from.areas, to.areas)!;
  const rb = buildRoutebook({ index: new RoutebookIndex(data), route, from, to });
  const midItem = rb.items.find((i) => i.source === "mid")!;

  it("gives the platforms the route passes to the nearest operational point", () => {
    expect(midItem.data?.platforms).toEqual([{ id: "pe1", label: "Spor 1", length: 220, height: "550 mm" }]);
    expect(rb.items.find((i) => i.kind === "origin")!.data).not.toHaveProperty("platforms");
  });

  it("lists the servicing installations of the OP's sidings", () => {
    expect(midItem.data?.servicing).toEqual(["refuelling", "waterRestocking"]);
  });

  it("keeps the signal's distance to the danger point", () => {
    expect(rb.items.find((i) => i.kind === "signal")!.data).toMatchObject({ dangerPoint: 120 });
  });

  it("marks the D2 rows as shown", () => {
    const rows = d2Contents(rb);
    expect(rows.find((r) => r.id === "2.3.5 – 2.3.8")!.state).toBe("shown");
    expect(rows.find((r) => r.id === "2.3.10")!.state).toBe("shown");
    expect(rows.find((r) => r.id === "2.2.1.2 / 2.3.9")!.state).toBe("notInRinf");
  });

  it("words a platform", () => {
    expect(platformText({ id: "x", label: "Spor 4", length: 215.6, height: "550 mm", curved: true })).toBe("Spor 4: 216 m, 550 mm, curved");
    expect(platformText({ id: "x", ident: "Plattform" })).toBe("Plattform");
  });
});

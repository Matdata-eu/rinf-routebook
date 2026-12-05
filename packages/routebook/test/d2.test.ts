import { describe, expect, it } from "vitest";
import { D2_ELEMENTS, RINF_GAPS, d2Contents, parseDocuments, tunnelDetailsText, type RoutebookItem, type Stretch } from "@routebook/routebook";

const item = (kind: RoutebookItem["kind"], distance: number): RoutebookItem => ({ kind, distance, quality: "rinf" });
const items = [item("origin", 0), item("line", 0), item("signal", 400), item("tunnel", 1200), item("destination", 3000)];
// three 1000 m stretches: GSM-R on the first two only; ETCS not applicable then level 2; nothing about radio elsewhere
const stretches: Stretch[] = [
  { start: 0, end: 1000, track: "T1", speed: 100, params: { gsmR: "BL3", energySupply: "AC", contactLine: "OCL" }, notApplicable: ["etcsLevel", "etcsBaseline"], notYetAvailable: ["maxTrainCurrent"] },
  { start: 1000, end: 2000, track: "T2", speed: 100, params: { gsmR: "BL3", energySupply: "AC", contactLine: "OCL" }, notApplicable: ["etcsLevel", "etcsBaseline"], notYetAvailable: ["maxTrainCurrent"] },
  { start: 2000, end: 3000, track: "T3", params: { energySupply: "AC", contactLine: "OCL", etcsLevel: "2", etcsBaseline: "3" }, notYetAvailable: ["maxTrainCurrent"] },
];
const rb = { items, stretches, length: 3000 };
const row = (id: string, title?: string) => d2Contents(rb).find((r) => r.id === id && (!title || r.title.startsWith(title)))!;

describe("TSI OPE D2 contents", () => {
  it("lists each element once, with the blank rows left out", () => {
    const keys = D2_ELEMENTS.map((e) => `${e.id} ${e.title}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const blank of ["3.1.5", "3.1.6", "3.2.6", "3.2.8"]) expect(D2_ELEMENTS.some((e) => e.id.split(" / ").includes(blank))).toBe(false);
    for (const e of D2_ELEMENTS) if (e.source.type === "gap") expect(RINF_GAPS.map((g) => g.field)).toContain((e.source as { field: string }).field);
  });

  it("shows items that are on the route, and says when RINF lists none", () => {
    expect(row("2.2.3").state).toBe("shown");
    expect(row("3.2.3", "Tunnels: location").state).toBe("shown");
    expect(row("3.3.5 / 3.3.6").state).toBe("none");
    expect(row("2.1.1").state).toBe("shown");
  });

  it("gives section parameters their share of the route", () => {
    expect(row("3.3.1").state).toBe("shown");
    // an element with several parameters counts each of them
    expect(d2Contents({ ...rb, stretches: stretches.map((s) => ({ ...s, params: { energySupply: "AC" } })) }).find((r) => r.id === "3.3.1")!.shares!.value).toBeCloseTo(0.5);
    const gsm = row("3.1.7", "GSM-R version");
    expect(gsm.state).toBe("partly");
    expect(gsm.shares!.value).toBeCloseTo(2 / 3);
    expect(gsm.shares!.notPublished).toBeCloseTo(1 / 3);
    expect(row("3.3.2").state).toBe("notYetAvailable");
    expect(row("3.4.4", "Other radio").state).toBe("notPublished");
    expect(row("3.1.4").state).toBe("partly");
  });

  it("counts ETCS not applicable on part of the route as declared", () => {
    const etcs = d2Contents({ ...rb, stretches: stretches.map((s) => ({ ...s, params: { ...s.params, protectionLegacy: "ATC" } })) }).find((r) => r.id === "3.2.7")!;
    expect(etcs.state).toBe("shown");
  });

  it("shows every element RINF carries, and says which ones RINF can't state", () => {
    expect(D2_ELEMENTS.filter((e) => e.source.type === "later")).toEqual([]);
    expect(row("3.2.4").state).toBe("notInRinf");
    expect(row("2.3.5 – 2.3.8").state).toBe("none");
    expect(row("2.2.1.3").state).toBe("notInRinf");
  });

  it("reads the D2 parameters RINF keeps per track and per section of line", () => {
    const withAto = stretches.map((s, i) => ({ ...s, params: { ...s.params, ...(i === 2 ? { atoGrade: "GoA2" } : {}), operationalRegime: "Double track" }, notApplicable: [...(s.notApplicable ?? []), ...(i < 2 ? ["atoGrade", "atoVersion", "atoComm"] : [])] }));
    const rows = d2Contents({ ...rb, stretches: withAto });
    expect(rows.find((r) => r.id === "3.2.7" && r.title === "Operational regime")!.state).toBe("shown");
    const ato = rows.find((r) => r.id === "3.4.8 / 3.4.9")!;
    expect(ato.state).toBe("partly"); // version and communication system on the ATO stretch not published
    expect(ato.shares!.notApplicable).toBeCloseTo(2 / 3);
    expect(rows.find((r) => r.id === "3.4.10")!.state).toBe("notPublished");
  });

  it("says when the tunnels on the route have no safety details", () => {
    expect(row("3.2.3", "Tunnels: walkways").state).toBe("notPublished");
    const withDetails = d2Contents({ ...rb, items: items.map((i) => (i.kind === "tunnel" ? { ...i, data: { details: { walkway: "Yes" } } } : i)) });
    expect(withDetails.find((r) => r.id === "3.2.3" && r.title.startsWith("Tunnels: walkways"))!.state).toBe("shown");
  });

  it("parses document references and words tunnel details", () => {
    expect(parseDocuments("Rules.pdf <https://x/1/download>\nhttps://x/2")).toEqual([{ name: "Rules.pdf", url: "https://x/1/download" }, { name: "Document", url: "https://x/2" }]);
    expect(tunnelDetailsText({ walkway: "Yes", evacuationPoints: "No", fireCategory: "A", doc: "x" })).toBe("walkways, no evacuation and rescue points, fire category A");
    expect(tunnelDetailsText({ doc: "x" })).toBeUndefined();
  });

  it("says when the route runs over no RINF track", () => {
    const off = d2Contents({ items, length: 3000, stretches: [{ start: 0, end: 3000 }] });
    expect(off.find((r) => r.id === "3.3.1")!.state).toBe("noTrack");
  });

  it("doesn't call parameters unpublished on a bundle without section parameters", () => {
    expect(d2Contents({ items, length: 3000 }).find((r) => r.id === "3.3.1")!.state).toBe("later");
  });
});

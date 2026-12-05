import { describe, expect, it } from "vitest";
import { SparqlClient, assembleSnapshot, conceptLabels, localizeSnapshot, pickLang, type RawResults, type Snapshot } from "@routebook/rinf-client";
import { fromWebBundle, toWebBundle } from "@routebook/rinf-client/compact";

const ERA = "http://data.europa.eu/949/";
const AC = `${ERA}concepts/energy-supply-systems/AC20`;

describe("pickLang", () => {
  const names = { nb: "Oslo sentralstasjon", en: "Oslo Central Station", "": "Oslo S" };
  it("takes the user's language, its base, then English, untagged, any", () => {
    expect(pickLang(names, "nb")).toEqual({ value: "Oslo sentralstasjon", lang: "nb" });
    expect(pickLang({ "nb-no": "x", en: "y" }, "nb")).toEqual({ value: "x", lang: "nb-no" });
    expect(pickLang(names, "de")).toEqual({ value: "Oslo Central Station", lang: "en" });
    expect(pickLang({ "": "Oslo S", sv: "Oslo" }, "de")).toEqual({ value: "Oslo S", lang: "" });
    expect(pickLang({ sv: "Oslo C", nb: "Oslo S" }, "de")).toEqual({ value: "Oslo S", lang: "nb" });
    expect(pickLang({}, "de")).toBeUndefined();
    expect(pickLang(undefined, "de")).toBeUndefined();
  });
});

describe("language-tagged data", () => {
  const r: RawResults = { ops: [], opAreas: [], opPoints: [], lines: [], sols: [], netelements: [], netrelations: [], tracks: [], trackElements: [], trackParents: [], features: [], tunnels: [], tunnelAreas: [], geometry: [] };
  r.ops = [
    { op: "o1", uopid: "NOOSL", name: "Oslo S", nameLang: "nb" },
    { op: "o1", uopid: "NOOSL", name: "Oslo Central", nameLang: "en" },
    { op: "o2", uopid: "NOXX", name: "Untagged" },
  ];
  r.tracks = [{ track: "t1", kind: `${ERA}RunningTrack` }];
  r.trackParams = [
    { track: "t1", key: "energySupply", v: AC, label: "AC 15kV-16.7Hz" },
    { track: "t1", key: "gauge", v: "1435" },
  ];
  const s = assembleSnapshot(r, { endpoint: "e", graph: "g", country: "NOR" });

  it("keeps the OP names per language and the concepts behind parameter values", () => {
    expect(s.ops[0]).toMatchObject({ name: "Oslo S", names: { nb: "Oslo S", en: "Oslo Central" } });
    expect(s.ops[1]).not.toHaveProperty("names");
    expect(s.tracks[0]!.paramConcepts).toEqual({ energySupply: [AC] });
  });

  it("shows names and code list values in the user's language", () => {
    const withLabels: Snapshot = { ...s, labels: [[AC, { en: "AC 15kV-16.7Hz", de: "Wechselstrom 15 kV 16,7 Hz" }]] };
    const de = localizeSnapshot(withLabels, "de");
    expect(de.ops[0]).toMatchObject({ name: "Oslo Central", nameLang: "en" });
    expect(de.ops[1]!.name).toBe("Untagged");
    expect(de.tracks[0]!.params).toEqual({ energySupply: "Wechselstrom 15 kV 16,7 Hz", gauge: "1435" });
    const nb = localizeSnapshot(withLabels, "nb");
    expect(nb.ops[0]).toMatchObject({ name: "Oslo S", nameLang: "nb" });
    expect(nb.tracks[0]!.params!.energySupply).toBe("AC 15kV-16.7Hz");
  });

  it("keeps a value whose concept has no label", () => {
    expect(localizeSnapshot({ ...s, labels: [["other", { de: "x" }]] }, "de").tracks[0]!.params!.energySupply).toBe("AC 15kV-16.7Hz");
  });

  it("carries the labels through the web bundle", () => {
    const withLabels: Snapshot = { ...s, geometry: {}, topology: { netElements: [], netRelations: [] }, labels: [[AC, { de: "Wechselstrom" }]] };
    const parts = toWebBundle(withLabels) as Record<string, unknown>;
    expect(parts.labels).toBeDefined();
    expect(fromWebBundle(JSON.parse(JSON.stringify(parts))).labels).toEqual([[AC, { de: "Wechselstrom" }]]);
    expect(fromWebBundle(JSON.parse(JSON.stringify({ ...parts, labels: undefined }))).labels).toBeUndefined();
  });
});

describe("conceptLabels", () => {
  it("asks for the labels of the concepts in use, in batches, with their language tags", async () => {
    const queries: string[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const q = new URLSearchParams(String(init.body)).get("query")!;
      queries.push(q);
      return new Response(JSON.stringify({ head: { vars: ["c", "label"] }, results: { bindings: [
        { c: { type: "uri", value: AC }, label: { type: "literal", value: "AC 15kV-16.7Hz", "xml:lang": "en" } },
        { c: { type: "uri", value: AC }, label: { type: "literal", value: "Wechselstrom", "xml:lang": "DE" } },
      ] } }));
    }) as unknown as typeof fetch;
    const client = new SparqlClient({ graph: "g", endpoint: "https://sparql.test", fetchImpl });
    const tracks = [{ id: "t", kind: "running" as const, elements: [], partOf: [], paramConcepts: { energySupply: [AC, "not an iri"] } }];
    const labels = await conceptLabels(client, { tracks });
    expect(labels).toEqual([[AC, { en: "AC 15kV-16.7Hz", de: "Wechselstrom" }]]);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain(`VALUES ?c { <${AC}> }`);
    expect(await conceptLabels(client, { tracks: [] })).toEqual([]);
  });
});

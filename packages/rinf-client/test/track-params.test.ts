import { describe, expect, it } from "vitest";
import { assembleSnapshot, raisedPantographsText, type RawResults } from "@routebook/rinf-client";

const ERA = "http://data.europa.eu/949/";
const empty = (): RawResults => ({ ops: [], opAreas: [], opPoints: [], lines: [], sols: [], netelements: [], netrelations: [], tracks: [], trackElements: [], trackParents: [], features: [], tunnels: [], tunnelAreas: [], geometry: [] });
const meta = { endpoint: "e", graph: "g", country: "NOR" };

describe("section parameters", () => {
  const r = empty();
  r.tracks = [{ track: "t1", kind: `${ERA}RunningTrack` }, { track: "t2", kind: `${ERA}RunningTrack` }];
  r.trackParams = [
    { track: "t1", key: "energySupply", v: `${ERA}concepts/energy-supply-systems/AC20`, label: "AC 15kV-16.7Hz" },
    { track: "t1", key: "contactLine", v: `${ERA}concepts/contact-line-systems/10`, label: "Overhead contact line (OCL)" },
    { track: "t1", key: "protectionLegacy", v: `${ERA}concepts/x/2`, label: "PZB" },
    { track: "t1", key: "protectionLegacy", v: `${ERA}concepts/x/1`, label: "LZB" },
    { track: "t1", key: "raisedPantographs.number", v: "2" },
    { track: "t1", key: "raisedPantographs.distance", v: "250" },
    { track: "t1", key: "raisedPantographs.speed", v: "200" },
    { track: "t2", key: "gauge", v: `${ERA}concepts/nominal-track-gauges/30` },
    { track: "nope", key: "gauge", v: "1435" },
    { track: "t2", key: "bigMetalMass", v: "true" },
    { track: "t2", key: "trainIntegrity", v: "false" },
    { track: "t2", key: "atoGrade", v: `${ERA}concepts/ato-grades-automation/GoA2`, label: "GoA2" },
    { track: "t2", key: "operationalRegime", v: `${ERA}concepts/operational-regimes/1`, label: "Double track" },
  ];
  r.trackStates = [
    { track: "t1", state: `${ERA}notApplicable`, prop: `${ERA}etcs` },
    { track: "t2", state: `${ERA}notYetAvailable`, prop: `${ERA}contactLineSystem` },
    // a statement next to a value: the value wins
    { track: "t1", state: `${ERA}notYetAvailable`, prop: `${ERA}energySupplySystem` },
    { track: "t2", state: `${ERA}notYetAvailable`, prop: `${ERA}somethingElse` },
    { track: "t1", state: `${ERA}notApplicable`, prop: `${ERA}atoGradeAutomation` },
    { track: "t1", state: `${ERA}notYetAvailable`, prop: `${ERA}operatingLanguage` },
  ];
  r.trackSeparations = [
    { track: "t1", sep: "p1", kind: "phase", km: "8.8467E1", length: "54", pantographLowered: "false", switchOffBreaker: "true" },
    { track: "t1", sep: "p1", kind: "phase", km: "88.467" },
  ];
  r.trackElements = [{ track: "t1", ne: "A" }, { track: "t2", ne: "B" }];
  r.trackPlatforms = [
    { pe: "pe1", label: "Spor 1", ident: "Plattform", length: "2.16E2", heightV: `${ERA}concepts/platform-heights/160`, height: "550 mm", ne: "A", startOff: "100", endOff: "316" },
    { pe: "pe1", label: "Spor 1", ne: "A", startOff: "100", endOff: "316" },
    { pe: "pe2", ne: "Z", startOff: "0", endOff: "50", curved: "true" },
  ];
  r.trackServicing = [
    { track: "t2", installation: `${ERA}hasRefuelling` },
    { track: "t2", installation: `${ERA}hasToiletDischarge` },
    { track: "t2", installation: `${ERA}hasRefuelling` },
    { track: "t2", installation: `${ERA}somethingElse` },
  ];
  r.trackParams.push({ track: "t1", key: "imCode", v: "0076" });
  const s = assembleSnapshot(r, meta);
  const [t1, t2] = s.tracks;

  it("keeps the labels of the values, several values joined", () => {
    expect(t1!.params).toEqual({
      contactLine: "Overhead contact line (OCL)",
      energySupply: "AC 15kV-16.7Hz",
      raisedPantographs: "2 pantographs at least 250 m apart, up to 200 km/h",
      protectionLegacy: "LZB, PZB",
      imCode: "0076",
    });
    // no label: the code at the end of the concept IRI
    expect(t2!.params).toEqual({ gauge: "30", bigMetalMass: "Present", trainIntegrity: "Not required", atoGrade: "GoA2", operationalRegime: "Double track" });
  });

  it("maps not applicable / not yet available statements to the parameters they cover", () => {
    expect(t1!.notApplicable).toEqual(["etcsLevel", "etcsBaseline", "atoGrade"]);
    expect(t1!.notYetAvailable).toEqual(["operatingLanguage"]);
    expect(t2!.notYetAvailable).toEqual(["contactLine", "energySupply", "maxTrainCurrent"]);
  });

  it("reads separations once, with their flags", () => {
    expect(t1!.separations).toEqual([{ id: "p1", kind: "phase", km: 88.467, length: 54, pantographLowered: false, switchOffBreaker: true }]);
    expect(t2!.separations).toBeUndefined();
  });

  it("gives platform edges to the running tracks on their elements", () => {
    expect(t1!.platforms).toEqual([{ id: "pe1", label: "Spor 1", ident: "Plattform", length: 216, height: "550 mm", areas: [{ ne: "A", start: 100, end: 316 }] }]);
    expect(t2!.platforms).toBeUndefined();
  });

  it("reads the servicing installations stated as present", () => {
    expect(t2!.servicing).toEqual(["refuelling", "toiletDischarge"]);
    expect(t1!.servicing).toBeUndefined();
  });

  it("words the raised pantographs requirement", () => {
    expect(raisedPantographsText("1", "0", "40")).toBe("1 pantograph, up to 40 km/h");
    expect(raisedPantographsText(undefined, undefined, undefined)).toBeUndefined();
  });

  it("leaves tracks alone when the results have no parameters (data fetched before)", () => {
    const old = empty();
    old.tracks = [{ track: "t1", kind: `${ERA}RunningTrack` }];
    expect(assembleSnapshot(old, meta).tracks[0]).not.toHaveProperty("params");
  });
});

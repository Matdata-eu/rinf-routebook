import { describe, expect, it } from "vitest";
import { DEFAULT_ENDPOINT, datasetsApiFor, environmentFolder, environmentOf, environmentSetting, parseEnvironments } from "../src/index.js";

describe("RINF environments", () => {
  it("knows PROD and UAT, with their endpoints and dataset explorers", () => {
    expect(environmentOf(undefined).endpoint).toBe(DEFAULT_ENDPOINT);
    const uat = environmentOf("UAT");
    expect(uat.endpoint).toBe("https://graph.uat.data.test-era.europa.eu/repositories/rinf-plus");
    expect(datasetsApiFor(uat.endpoint)).toBe(uat.datasetsApi);
    expect(() => environmentOf("test")).toThrow(/prod or uat/);
  });

  it("parses a list of environments", () => {
    expect(parseEnvironments(undefined).map((e) => e.key)).toEqual(["prod"]);
    expect(parseEnvironments("prod, uat prod").map((e) => e.key)).toEqual(["prod", "uat"]);
  });

  it("keeps each environment's data in its own folder", () => {
    expect(environmentFolder("prod")).toBe("");
    expect(environmentFolder("uat")).toBe("uat");
  });

  it("reads UAT settings from ROUTEBOOK_UAT_*, never UAT's endpoint from PROD's", () => {
    const vars = { ROUTEBOOK_SPARQL_ENDPOINT: "https://prod.test/sparql", ROUTEBOOK_DATASETS: "all", ROUTEBOOK_UAT_DATASETS: "" };
    expect(environmentSetting(vars, "prod", "SPARQL_ENDPOINT")).toBe("https://prod.test/sparql");
    expect(environmentSetting(vars, "uat", "SPARQL_ENDPOINT")).toBeUndefined();
    expect(environmentSetting(vars, "uat", "DATASETS", true)).toBe("all");
    expect(environmentSetting({ ...vars, ROUTEBOOK_UAT_DATASETS: "NOR" }, "uat", "DATASETS", true)).toBe("NOR");
  });
});

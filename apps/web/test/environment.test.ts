import { describe, expect, it } from "vitest";
import { dataBase, environmentsOf, pickEnvironment } from "../src/environment.js";

describe("RINF environment", () => {
  it("offers PROD alone unless the server lists more", () => {
    expect(environmentsOf({})).toEqual([{ key: "prod", label: "PROD" }]);
    expect(environmentsOf({ environments: [] })).toEqual([{ key: "prod", label: "PROD" }]);
    expect(environmentsOf({ environments: [{ key: "prod" }, { key: "UAT" }, { key: "uat" }, { key: "../x" }] })).toEqual([
      { key: "prod", label: "PROD" },
      { key: "uat", label: "UAT" },
    ]);
  });

  it("takes ?env= when the server has it, else the server's default", () => {
    const list = environmentsOf({ environments: [{ key: "prod", label: "PROD" }, { key: "uat", label: "UAT" }] });
    expect(pickEnvironment(list, "uat").key).toBe("uat");
    expect(pickEnvironment(list, "UAT").key).toBe("uat");
    expect(pickEnvironment(list, null).key).toBe("prod");
    expect(pickEnvironment(list, "test").key).toBe("prod");
    expect(pickEnvironment(environmentsOf({}), "uat").key).toBe("prod");
  });

  it("reads PROD's data from the root and UAT's from uat/", () => {
    expect(dataBase("./", { key: "prod" })).toBe("./");
    expect(dataBase("./", { key: "uat" })).toBe("./uat/");
    expect(dataBase("/rb/", { key: "uat" })).toBe("/rb/uat/");
  });
});

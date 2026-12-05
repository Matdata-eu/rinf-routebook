import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scan, scanDir } from "./i18n-scan.js";

const SRC = fileURLToPath(new URL("../src", import.meta.url));

/**
 * Files whose texts have not moved into the message catalogue yet (rinf-routebook#19).
 * This list may only shrink: take a file off once its texts go through t() or tx().
 */
const NOT_YET = new Set([
  "basemaps.ts",
  "datasets-dialog.ts",
  "datasets.ts",
  "disclaimer.ts",
  "drive-view.ts",
  "engine.ts",
  "environment.ts",
  "help.ts",
  "line-strip.ts",
  "main.ts",
  "schematic.ts",
]);

describe("UI texts", () => {
  const hits = scanDir(SRC, (rel) => rel.startsWith("i18n/") || rel.endsWith(".d.ts"));

  it("go through the message catalogue", () => {
    const left = hits.filter((h) => !NOT_YET.has(h.file)).map((h) => `${h.file}:${h.line} ${h.text}`);
    expect(left).toEqual([]);
  });

  it("are still left in every file on the not-yet list", () => {
    const files = new Set(hits.map((h) => h.file));
    expect([...NOT_YET].filter((f) => !files.has(f))).toEqual([]);
  });

  it("finds a hardcoded text and honours i18n-ignore", () => {
    expect(scan("x.ts", `b.textContent = "Show more";`)).toHaveLength(1);
    expect(scan("x.ts", `b.textContent = "Show more"; // i18n-ignore`)).toHaveLength(0);
    expect(scan("x.ts", `b.textContent = t("more");`)).toHaveLength(0);
  });
});

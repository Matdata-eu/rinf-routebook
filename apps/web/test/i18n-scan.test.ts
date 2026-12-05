import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scan, scanDir } from "./i18n-scan.js";

const SRC = fileURLToPath(new URL("../src", import.meta.url));

describe("UI texts", () => {
  const hits = scanDir(SRC, (rel) => rel.startsWith("i18n/") || rel.endsWith(".d.ts"));

  it("go through the message catalogue", () => {
    const left = hits.map((h) => `${h.file}:${h.line} ${h.text}`);
    expect(left).toEqual([]);
  });

  it("finds a hardcoded text and honours i18n-ignore", () => {
    expect(scan("x.ts", `b.textContent = "Show more";`)).toHaveLength(1);
    expect(scan("x.ts", `b.textContent = "Show more"; // i18n-ignore`)).toHaveLength(0);
    expect(scan("x.ts", `b.textContent = t("more");`)).toHaveLength(0);
  });
});

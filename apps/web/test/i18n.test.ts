import { describe, expect, it } from "vitest";
import { LANGUAGES, detectLang } from "../src/i18n/languages.js";
import { fmtNumber, setLangForTests, t, tx } from "../src/i18n/index.js";
import { kindLabel, qualityLabel } from "../src/strip.js";

describe("languages", () => {
  it("offers the 24 official EU languages", () => {
    expect(LANGUAGES).toHaveLength(24);
    expect(new Set(LANGUAGES.map((l) => l.code)).size).toBe(24);
  });

  it("picks the URL, then the stored choice, then the browser, then English", () => {
    expect(detectLang("?lang=fr", "de", ["nl-BE"])).toBe("fr");
    expect(detectLang("?lang=xx", "de", ["nl-BE"])).toBe("de");
    expect(detectLang("", null, ["nb-NO", "nl-BE"])).toBe("nl");
    expect(detectLang("", null, ["nb-NO"])).toBe("en");
  });

  it("falls back to English for a message without a translation, and fills placeholders", () => {
    setLangForTests("de", { "lang.label": "Sprache" });
    expect(t("lang.label")).toBe("Sprache");
    expect(t("lang.title")).toBe("Language of the app and of the RINF code lists");
    setLangForTests("en");
  });

  it("translates texts from the packages by their English text, and keeps them where it has none", () => {
    setLangForTests("de", { "=Not published": "Nicht veröffentlicht", "kind.tunnel": "Tunnel", "quality.rinf": "Aus RINF" });
    expect(tx("Not published")).toBe("Nicht veröffentlicht");
    expect(tx("Not applicable")).toBe("Not applicable");
    expect(kindLabel("tunnel")).toBe("Tunnel");
    expect(kindLabel("signal")).toBe("Signal");
    expect(kindLabel("somethingNew")).toBe("somethingNew");
    expect(qualityLabel("rinf")).toEqual({ short: "R", title: "Aus RINF" });
    expect(fmtNumber(1234.5, 1)).toBe("1.234,5");
    setLangForTests("en");
    expect(fmtNumber(1234.5, 1)).toBe("1,234.5");
  });
});

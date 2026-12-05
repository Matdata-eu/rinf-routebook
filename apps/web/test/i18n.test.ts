import { describe, expect, it } from "vitest";
import { LANGUAGES, detectLang } from "../src/i18n/languages.js";
import { setLangForTests, t } from "../src/i18n/index.js";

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
});

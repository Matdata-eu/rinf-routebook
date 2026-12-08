import { describe, expect, it } from "vitest";
import { LANGUAGES, detectLang } from "../src/i18n/languages.js";
import { readFileSync } from "node:fs";
import { en } from "../src/i18n/en.js";
import { fmtNumber, loadLocale, pageLang, richTokens, setLangForTests, t, tn, tx } from "../src/i18n/index.js";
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

  it("marks the page with the language its texts are in", async () => {
    expect(pageLang()).toBe("en");
    // picked, but no translation loaded: the texts are English
    setLangForTests("de");
    expect(pageLang()).toBe("en");
    await loadLocale("de");
    expect(pageLang()).toBe("de");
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

  it("picks plural forms by the language's rules", () => {
    expect(tn("meta.datasets", 1)).toBe("1 RINF dataset");
    expect(tn("meta.datasets", 3)).toBe("3 RINF datasets");
    setLangForTests("pl", { "meta.datasets.one": "{count} zbiór", "meta.datasets.few": "{count} zbiory", "meta.datasets.many": "{count} zbiorów" });
    expect([1, 3, 5].map((n) => tn("meta.datasets", n))).toEqual(["1 zbiór", "3 zbiory", "5 zbiorów"]);
    setLangForTests("en");
  });

  it("names a message for every static text in index.html, with the same English", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const texts = [...html.matchAll(/data-i18n="([^"]+)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]);
    const attrs = [...html.matchAll(/<[^>]*data-i18n-[^>]*>/g)].flatMap(([tag]) =>
      [...tag.matchAll(/data-i18n-(title|aria-label|placeholder)="([^"]+)"/g)].map((m) => [m[2], new RegExp(`\\s${m[1]}="([^"]*)"`).exec(tag)?.[1]]),
    );
    expect(texts.length).toBeGreaterThan(15);
    expect(attrs.length).toBeGreaterThan(15);
    for (const [key, english] of [...texts, ...attrs]) expect([key, (en as Record<string, string>)[key!]]).toEqual([key, english]);
  });

  it("splits inline markup from a message without parsing HTML", () => {
    expect(richTokens("Die Schaltfläche {datasets} zeigt <b>Bereit</b> und <code>x</code> <img src=x onerror=alert(1)>")).toEqual([
      { text: "Die Schaltfläche " },
      { slot: "datasets" },
      { text: " zeigt " },
      { tag: "b", text: "Bereit" },
      { text: " und " },
      { tag: "code", text: "x" },
      { text: " <img src=x onerror=alert(1)>" },
    ]);
  });

  it("keeps the markup of every help message well formed", () => {
    for (const [key, text] of Object.entries(en).filter(([k]) => k.startsWith("help."))) {
      const rest = richTokens(text).filter((tok) => "text" in tok && !("tag" in tok)).map((tok) => (tok as { text: string }).text).join("");
      expect([key, /<\/?(b|code)>/.test(rest)]).toEqual([key, false]);
    }
  });
});

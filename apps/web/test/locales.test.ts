import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en.js";
import { richTokens, type LocaleFile } from "../src/i18n/index.js";
import { LANGUAGES } from "../src/i18n/languages.js";
import { packageTexts } from "../src/i18n/sources.js";
import { LEGAL_KEYS } from "../src/disclaimer.js";

const DIR = fileURLToPath(new URL("../src/i18n/locales/", import.meta.url));
const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));
const ENGLISH: Record<string, string> = { ...en, ...Object.fromEntries(packageTexts().map((s) => [`=${s}`, s])) };
const PLURAL_BASES = new Set(Object.keys(en).filter((k) => k.endsWith(".other")).map((k) => k.slice(0, -".other".length)));

/** The English a key translates: its message, its package text, or for a plural form the "other" form. */
function englishOf(key: string, code: string): string | undefined {
  if (key in ENGLISH) return ENGLISH[key];
  const dot = key.lastIndexOf(".");
  const base = key.slice(0, dot), form = key.slice(dot + 1);
  if (!PLURAL_BASES.has(base)) return undefined;
  const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories as string[];
  return forms.includes(form) ? en[`${base}.other` as keyof typeof en] : undefined;
}

const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const tags = (s: string) => richTokens(s).flatMap((t) => ("tag" in t ? [t.tag] : [])).sort();

describe.each(files)("translation %s", (file) => {
  const code = file.replace(/\.json$/, "");
  const locale = JSON.parse(readFileSync(DIR + file, "utf8")) as LocaleFile;
  const entries = Object.entries(locale.messages) as Array<[string, string]>;

  it("is one of the 23 languages besides English, and says whether it is reviewed", () => {
    expect(LANGUAGES.map((l) => l.code as string).filter((c) => c !== "en")).toContain(code);
    expect(["machine", "reviewed"]).toContain(locale.meta.status);
    for (const key of locale.meta.reviewed ?? []) expect(locale.messages).toHaveProperty([key]);
  });

  it("only has keys the app still uses (messages, plural forms of the language, current package texts)", () => {
    expect(entries.filter(([k]) => englishOf(k, code) === undefined).map(([k]) => k)).toEqual([]);
  });

  it("leaves the disclaimer's legal texts in English (no translation until someone checks one)", () => {
    expect(entries.map(([k]) => k).filter((k) => (LEGAL_KEYS as readonly string[]).includes(k))).toEqual([]);
  });

  it("keeps every {placeholder} and inline tag of the English", () => {
    const wrong = entries.filter(([k, v]) => {
      const english = englishOf(k, code);
      if (english === undefined || typeof v !== "string") return true;
      // a plural "one" form may write the number out instead of {count}
      const want = slots(english).filter((s) => !(s === "count" && /\.(one|zero|two)$/.test(k)));
      const have = slots(v).filter((s) => !(s === "count" && /\.(one|zero|two)$/.test(k)));
      return JSON.stringify(want) !== JSON.stringify(have) || JSON.stringify(tags(english)) !== JSON.stringify(tags(v));
    });
    expect(wrong.map(([k]) => k)).toEqual([]);
  });

  // I18N_REPORT=<code> pnpm vitest run apps/web/test/locales.test.ts lists what the file still lacks
  if (process.env.I18N_REPORT === code) {
    it("reports the missing texts", () => {
      const missing = Object.keys(ENGLISH).filter((k) => !(LEGAL_KEYS as readonly string[]).includes(k) && !(k in locale.messages) && !(k.endsWith(".one") && `${k.slice(0, -4)}.other` in locale.messages));
      console.log(JSON.stringify(Object.fromEntries(missing.map((k) => [k, ENGLISH[k]])), null, 2));
    });
  }
});

describe("translations", () => {
  it("cover every official EU language besides English", () => {
    const have = new Set(files.map((f) => f.replace(/\.json$/, "")));
    expect(LANGUAGES.map((l) => l.code as string).filter((c) => c !== "en" && !have.has(c))).toEqual([]);
  });
});

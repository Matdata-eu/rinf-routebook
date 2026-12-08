/// <reference types="vite/client" />
import { en, type Catalogue, type MessageKey, type PluralKey } from "./en.js";
import { LANGUAGES, LANG_STORAGE_KEY, detectLang, isLang, type Lang } from "./languages.js";

export { LANGUAGES, detectLang, isLang, type Lang, type MessageKey, type PluralKey };

const storage = (): Storage | undefined => {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
};

let current: Lang = typeof location === "undefined" ? "en" : detectLang(location.search, storage()?.getItem(LANG_STORAGE_KEY) ?? null, typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language]);
let catalogue: Catalogue = {};

/** The language the app shows (and the one RINF labels are picked in). */
export const lang = (): Lang => current;

/** A translation file (locales/<code>.json): its messages, and whether people have reviewed it. */
export interface LocaleFile {
  meta: {
    /** "machine": machine-translated, not yet checked by a native speaker; "reviewed": checked. */
    status: "machine" | "reviewed";
    /** Keys a reviewer has checked in a machine-translated file. */
    reviewed?: string[];
  };
  messages: Catalogue;
}

const LOCALES = import.meta.glob<LocaleFile>("./locales/*.json", { import: "default" });
let status: LocaleFile["meta"]["status"] | undefined;

/** Whether the current language's texts are machine-translated and still wait for review. */
export const machineTranslated = (): boolean => status === "machine";

/** Load the translation of a language; English, or a language without a file, keeps the English texts. */
export async function loadLocale(code: Lang): Promise<void> {
  const load = code === "en" ? undefined : LOCALES[`./locales/${code}.json`];
  const file = load ? await load().catch(() => undefined) : undefined;
  catalogue = file?.messages ?? {};
  status = file?.meta.status;
}

// every module that shows text imports this one, so the translation is in place before any of them runs
if (current !== "en") await loadLocale(current);

/** The language the page's texts are in (<html lang>): the picked one when its translation loaded, else English. */
export const pageLang = (): Lang => (current === "en" || status !== undefined ? current : "en");

/** Install a catalogue for the current language (English needs none). */
export function useCatalogue(c: Catalogue): void {
  catalogue = c;
}

/** A message in the current language, English where it has no translation; {name} placeholders are filled from vars. */
export function t(key: MessageKey, vars: Record<string, string | number> = {}): string {
  const text = catalogue[key] ?? en[key];
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] !== undefined ? String(vars[k]) : m));
}

/** A message with plural forms, picked by count in the current language ({count} is filled in). */
export function tn(key: PluralKey, count: number, vars: Record<string, string | number> = {}): string {
  const form = new Intl.PluralRules(current).select(count);
  const all: Record<string, string | number> = { ...vars, count: fmtNumber(count) };
  const text = catalogue[`${key}.${form}`] ?? catalogue[`${key}.other`] ?? (form === "one" ? en[`${key}.one` as MessageKey] : undefined) ?? en[`${key}.other` as MessageKey];
  return (text ?? key).replace(/\{(\w+)\}/g, (m, k: string) => (all[k] !== undefined ? String(all[k]) : m));
}

/**
 * Text that comes from data or from the shared packages (parameter names, states, D2 element
 * titles, item kinds): translated by its English text, under the key "=<English text>", else as is.
 */
export function tx(english: string): string {
  return catalogue[`=${english}` as MessageKey] ?? english;
}

/** Numbers in the user's language (decimal comma where it is used). */
export function fmtNumber(n: number, digits = 0): string {
  return n.toLocaleString(current, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export type RichToken = { text: string } | { tag: "b" | "code"; text: string } | { slot: string };

/** Split a message with inline markup into tokens: <b>…</b>, <code>…</code>, {name} and plain text. */
export function richTokens(text: string): RichToken[] {
  const out: RichToken[] = [];
  let last = 0;
  for (const m of text.matchAll(/<(b|code)>(.*?)<\/\1>|\{(\w+)\}/g)) {
    if (m.index! > last) out.push({ text: text.slice(last, m.index) });
    out.push(m[1] ? { tag: m[1] as "b" | "code", text: m[2]! } : { slot: m[3]! });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/**
 * A message with inline markup, as DOM parts: <b>…</b> and <code>…</code> become strong and code
 * elements, {name} the given node or text. Never parsed as HTML, so a translation cannot inject any.
 */
export function rich(key: MessageKey, parts: Record<string, Node | string> = {}): Array<Node | string> {
  return richTokens(catalogue[key] ?? en[key]).map((tok) => {
    if ("slot" in tok) return parts[tok.slot] ?? `{${tok.slot}}`;
    if ("tag" in tok) {
      const node = document.createElement(tok.tag === "b" ? "strong" : "code");
      node.textContent = tok.text;
      return node;
    }
    return tok.text;
  });
}

const STATIC_ATTRIBUTES = ["title", "aria-label", "placeholder"] as const;

/**
 * The page's own texts in the current language: elements in index.html name their message with
 * data-i18n (text) and data-i18n-title / -aria-label / -placeholder. The English stays in the HTML.
 */
export function applyStaticTexts(root: ParentNode = document): void {
  for (const node of root.querySelectorAll<HTMLElement>("[data-i18n]")) node.textContent = t(node.dataset.i18n as MessageKey);
  for (const attr of STATIC_ATTRIBUTES) {
    for (const node of root.querySelectorAll<HTMLElement>(`[data-i18n-${attr}]`)) node.setAttribute(attr, t(node.getAttribute(`data-i18n-${attr}`) as MessageKey));
  }
}

/** Remember a new language and reload the page in it (?lang= in the URL, so a shared link keeps it). */
export function switchLang(next: string): void {
  if (!isLang(next) || next === current) return;
  storage()?.setItem(LANG_STORAGE_KEY, next);
  const url = new URL(location.href);
  url.searchParams.set("lang", next);
  location.assign(url.toString());
}

/** The language picker in the header: a select with each language in its own name. */
export function installLanguagePicker(select: HTMLSelectElement): void {
  document.documentElement.lang = pageLang();
  select.replaceChildren(
    ...LANGUAGES.map((l) => {
      const o = document.createElement("option");
      o.value = l.code;
      o.lang = l.code;
      o.textContent = l.name;
      o.selected = l.code === current;
      return o;
    }),
  );
  select.setAttribute("aria-label", t("lang.label"));
  select.title = [t("lang.title"), t("lang.dataNote"), machineTranslated() ? t("lang.machine") : ""].filter(Boolean).join(". ").replace(/\.\./g, ".");
  select.addEventListener("change", () => switchLang(select.value));
}

/** For tests: set the language without a reload. */
export function setLangForTests(l: Lang, c: Catalogue = {}): void {
  current = l;
  catalogue = c;
  status = undefined;
}

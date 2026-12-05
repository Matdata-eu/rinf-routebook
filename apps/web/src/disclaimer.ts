import { en, type MessageKey } from "./i18n/en.js";
import { lang, t } from "./i18n/index.js";
/**
 * The demo disclaimer: a hazard-striped banner across the top of the app, a
 * notice the user has to acknowledge once per wording, and a stamp on every
 * printed routebook. On by default, because a routebook built on public RINF
 * data as it is must not be mistaken for an operational document. Deployers
 * can change the wording or the publisher name in config.json (`disclaimer`),
 * or switch it off with `"disclaimer": false`, which makes the disclaimer
 * theirs to give.
 *
 * The default wording is legal text and stays in English in every language
 * until someone has checked a translation of it (Mathias, 2026-12-05): only the
 * buttons and a note that the notice is in English follow the user's language.
 */

export interface DisclaimerConfig {
  /** Who publishes the site, named in the notice (default: "The publisher of this site"). */
  publisher?: string;
  /** Replaces the banner line. */
  banner?: string;
  /** Replaces the title of the notice. */
  title?: string;
  /** Replaces the paragraphs of the notice. */
  text?: string[];
  /** Replaces the stamp on printed routebooks. */
  print?: string;
}

export interface Disclaimer {
  publisher: string;
  banner: string;
  title: string;
  text: string[];
  print: string;
  /** The parts that are the default (English) wording, marked lang="en" on the page; configured parts are in the deployer's language. */
  english: { banner: boolean; title: boolean; text: boolean; print: boolean };
}

/** Bump when the default wording changes, so everyone acknowledges the new one. */
export const DISCLAIMER_VERSION = "2026-10-17";
const ACCEPT_KEY = "routebook-disclaimer";

/** Marks the default publisher; shown as "the publisher of this site" in the user's language. */
export const DEFAULT_PUBLISHER = "The publisher of this site"; // i18n-ignore

/** The disclaimer's legal texts: always the English wording, never a translation. */
export const LEGAL_KEYS = [
  "disclaimer.banner",
  "disclaimer.title",
  "disclaimer.demo",
  "disclaimer.data",
  "disclaimer.liabilityDefault",
  "disclaimer.liability",
  "disclaimer.print",
] as const satisfies readonly MessageKey[];

const legal = (key: (typeof LEGAL_KEYS)[number], vars: Record<string, string> = {}): string =>
  en[key].replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

export function defaultDisclaimer(publisher = DEFAULT_PUBLISHER): Disclaimer {
  return {
    publisher,
    banner: legal("disclaimer.banner"),
    title: legal("disclaimer.title"),
    text: [
      legal("disclaimer.demo"),
      legal("disclaimer.data"),
      publisher === DEFAULT_PUBLISHER ? legal("disclaimer.liabilityDefault") : legal("disclaimer.liability", { publisher }),
    ],
    print: legal("disclaimer.print"),
    english: { banner: true, title: true, text: true, print: true },
  };
}

/** The disclaimer for a configuration: the defaults, the configured parts, or none when switched off. */
export function resolveDisclaimer(config: DisclaimerConfig | boolean | undefined): Disclaimer | undefined {
  if (config === false) return undefined;
  const c = config && typeof config === "object" ? config : {};
  const base = defaultDisclaimer(c.publisher?.trim() || DEFAULT_PUBLISHER);
  const text = Array.isArray(c.text) ? c.text.filter((t): t is string => typeof t === "string" && t.trim() !== "") : [];
  return {
    ...base,
    ...(c.banner?.trim() ? { banner: c.banner.trim() } : {}),
    ...(c.title?.trim() ? { title: c.title.trim() } : {}),
    ...(text.length ? { text } : {}),
    ...(c.print?.trim() ? { print: c.print.trim() } : {}),
    english: { banner: !c.banner?.trim(), title: !c.title?.trim(), text: !text.length, print: !c.print?.trim() },
  };
}

/** Mark a default-wording element as English when the page is in another language (screen readers, translation tools). */
function markEnglish(el: HTMLElement, english: boolean): void {
  if (english && lang() !== "en") el.lang = "en";
  else el.removeAttribute("lang");
}

/** A key for the acknowledgement: the version of the default wording, or a hash of custom wording. */
export function acceptanceKey(d: Disclaimer): string {
  const custom = JSON.stringify([d.title, d.text, d.banner]);
  let h = 0;
  for (const ch of custom) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return `${DISCLAIMER_VERSION}:${(h >>> 0).toString(36)}`;
}

let acceptedNow = false; // when storage is blocked, the acknowledgement lasts for this visit

export function disclaimerAccepted(d: Disclaimer, storage: Pick<Storage, "getItem"> | undefined = safeStorage()): boolean {
  if (acceptedNow) return true;
  try {
    return storage?.getItem(ACCEPT_KEY) === acceptanceKey(d);
  } catch {
    return false;
  }
}

export function acceptDisclaimer(d: Disclaimer, storage: Pick<Storage, "setItem"> | undefined = safeStorage()): void {
  acceptedNow = true;
  try {
    storage?.setItem(ACCEPT_KEY, acceptanceKey(d));
  } catch {
    /* not persisted; accepted for this visit */
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Put the disclaimer on the page: the banner (always visible, also printed), the
 * print stamp, and the notice to acknowledge on the first visit.
 */
export function installDisclaimer(d: Disclaimer, root: Document = document): void {
  const banner = root.getElementById("disclaimer");
  if (banner) {
    banner.replaceChildren();
    const icon = root.createElement("span");
    icon.className = "dc-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "⚠";
    const text = root.createElement("span");
    text.className = "dc-text";
    text.textContent = d.banner;
    markEnglish(text, d.english.banner);
    const more = root.createElement("button");
    more.type = "button";
    more.className = "dc-more";
    more.textContent = t("disclaimer.read");
    more.addEventListener("click", () => showNotice(d, root, false));
    banner.append(icon, text, more);
    banner.hidden = false;
  }
  const stamp = root.getElementById("print-stamp");
  if (stamp) {
    stamp.textContent = d.print;
    markEnglish(stamp, d.english.print);
    stamp.hidden = false;
  }
  if (!disclaimerAccepted(d)) showNotice(d, root, true);
}

function showNotice(d: Disclaimer, root: Document, mustAccept: boolean): void {
  let dlg = root.getElementById("disclaimer-notice") as HTMLDialogElement | null;
  if (!dlg) {
    dlg = root.createElement("dialog");
    dlg.id = "disclaimer-notice";
    dlg.className = "dc-notice";
    dlg.setAttribute("aria-labelledby", "dc-title");
    root.body.append(dlg);
  }
  dlg.replaceChildren();
  const stripe = root.createElement("div");
  stripe.className = "dc-stripe";
  const h = root.createElement("h2");
  h.id = "dc-title";
  h.textContent = d.title;
  markEnglish(h, d.english.title);
  dlg.append(stripe, h);
  for (const paragraph of d.text) {
    const p = root.createElement("p");
    p.textContent = paragraph;
    markEnglish(p, d.english.text);
    dlg.append(p);
  }
  if (d.english.text && lang() !== "en") {
    // say, in the user's language, why the notice is in English
    const p = root.createElement("p");
    p.className = "dc-machine";
    p.textContent = t("disclaimer.inEnglish");
    dlg.append(p);
  }
  const btn = root.createElement("button");
  btn.type = "button";
  btn.className = "btn dc-accept";
  btn.textContent = mustAccept ? t("disclaimer.accept") : t("common.close");
  btn.addEventListener("click", () => {
    if (mustAccept) acceptDisclaimer(d);
    dlg!.close();
  });
  dlg.append(btn);
  // the first notice cannot be dismissed with Escape or a click outside
  dlg.oncancel = (e) => {
    if (mustAccept) e.preventDefault();
  };
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
}

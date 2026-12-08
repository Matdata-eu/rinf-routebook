import type { Snapshot } from "./types.js";

const isEnglish = (tag: string) => tag === "en" || tag.startsWith("en-");

/**
 * A language-tagged value in the user's language: the language itself, then its base language
 * ("nb" for "nb-NO"), then English, then an untagged value, then any. Returns the value and its tag.
 */
export function pickLang(values: Record<string, string> | undefined, lang: string): { value: string; lang: string } | undefined {
  if (!values) return undefined;
  const tags = Object.keys(values);
  if (!tags.length) return undefined;
  const want = lang.toLowerCase();
  const base = want.split("-")[0]!;
  const tag =
    tags.find((t) => t === want) ??
    tags.find((t) => t.split("-")[0] === base) ??
    tags.find(isEnglish) ??
    tags.find((t) => t === "") ??
    tags.sort()[0]!;
  return { value: values[tag]!, lang: tag };
}

/**
 * A name in the user's language, like pickLang, with the language the name is really in. IMs tag
 * national names as English: Bane NOR publishes every name under "nb" and "en" with the same text,
 * Infrabel tags all of its names "en". So an English tag counts only where the name also has
 * another text in another language; the same text under a national tag takes that tag, and a name
 * tagged English only has no known language ("").
 */
export function pickName(names: Record<string, string> | undefined, lang: string): { value: string; lang: string } | undefined {
  const picked = pickLang(names, lang);
  if (!picked || !isEnglish(picked.lang)) return picked;
  const others = Object.entries(names!).filter(([tag]) => tag && !isEnglish(tag));
  const same = others.filter(([, text]) => text === picked.value).map(([tag]) => tag).sort()[0];
  if (same) return { value: picked.value, lang: same };
  return others.length ? picked : { value: picked.value, lang: "" };
}

/** How many values a parameter text holds (several values are joined by ", "). */
const valueCount = (text: string) => text.split(", ").length;

/**
 * The snapshot as a user reading `lang` sees it: OP names and code list values (section parameters)
 * in that language where RINF has them, else English, else what there is. IM free text (names that
 * exist in the national language only) stays as published; `nameLang` says which language it is.
 * A parameter keeps its published text unless every one of its values has a label and one of them
 * is in another language than English; `paramsEn` then keeps the published (English) text.
 */
export function localizeSnapshot(snapshot: Snapshot, lang: string): Snapshot {
  const labels = new Map(snapshot.labels ?? []);
  return {
    ...snapshot,
    ops: snapshot.ops.map((op) => {
      const picked = pickName(op.names, lang);
      return picked ? { ...op, name: picked.value, ...(picked.lang ? { nameLang: picked.lang } : {}) } : op;
    }),
    tracks: labels.size
      ? snapshot.tracks.map((t) => {
          if (!t.paramConcepts || !t.params) return t;
          const params = { ...t.params };
          const paramsEn: Record<string, string> = {};
          for (const [key, iris] of Object.entries(t.paramConcepts)) {
            const published = params[key];
            // a value that is no concept (a literal next to a code list value) has no label: keep the text
            if (published === undefined || valueCount(published) !== iris.length) continue;
            const picked = iris.map((iri) => pickLang(labels.get(iri), lang));
            if (!picked.every((p): p is { value: string; lang: string } => !!p?.value)) continue;
            // English is what the sync wrote (cleaned): only another language replaces it
            if (picked.every((p) => isEnglish(p.lang))) continue;
            const text = [...new Set(picked.map((p) => p.value))].sort().join(", ");
            if (text === published) continue;
            params[key] = text;
            paramsEn[key] = published;
          }
          return Object.keys(paramsEn).length ? { ...t, params, paramsEn } : t;
        })
      : snapshot.tracks,
  };
}

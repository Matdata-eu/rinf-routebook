import type { Snapshot } from "./types.js";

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
    tags.find((t) => t === "en" || t.startsWith("en-")) ??
    tags.find((t) => t === "") ??
    tags.sort()[0]!;
  return { value: values[tag]!, lang: tag };
}

/**
 * The snapshot as a user reading `lang` sees it: OP names and code list values (section parameters)
 * in that language where RINF has them, else English, else what there is. IM free text (names that
 * exist in the national language only) stays as published; `nameLang` says which language it is.
 */
export function localizeSnapshot(snapshot: Snapshot, lang: string): Snapshot {
  const labels = new Map(snapshot.labels ?? []);
  const label = (iri: string) => pickLang(labels.get(iri), lang)?.value;
  return {
    ...snapshot,
    ops: snapshot.ops.map((op) => {
      const picked = pickLang(op.names, lang);
      return picked ? { ...op, name: picked.value, ...(picked.lang ? { nameLang: picked.lang } : {}) } : op;
    }),
    tracks: labels.size
      ? snapshot.tracks.map((t) => {
          if (!t.paramConcepts || !t.params) return t;
          const params = { ...t.params };
          for (const [key, iris] of Object.entries(t.paramConcepts)) {
            const texts = iris.map(label);
            // only when every value has a label, so a value is never lost
            if (params[key] !== undefined && texts.every((x): x is string => !!x)) params[key] = [...new Set(texts)].sort().join(", ");
          }
          return { ...t, params };
        })
      : snapshot.tracks,
  };
}

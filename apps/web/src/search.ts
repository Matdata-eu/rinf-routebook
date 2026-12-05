/** Letters that Unicode does not decompose into a base letter and a mark. */
const FOLD: Record<string, string> = { ø: "o", æ: "ae", œ: "oe", ß: "ss", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i", ħ: "h", ŧ: "t" };

/**
 * Lowercase, strip diacritics and fold the letters that have no decomposition, so that
 * "lillestrom" finds "Lillestrøm", "asker" finds "Åsker", "lodz" finds "Łódź" and "strasse" "Straße".
 */
export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[øæœßłđðþıħŧ]/g, (c) => FOLD[c]!)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** What the search needs of an operational point: an index entry or a full OP of a bundle. */
export interface Searchable {
  uopid: string;
  name: string;
  /** era:opType IRI or its last part ("10" = station). */
  type?: string;
  /** Can be the end of a route (an index entry says so; a full OP has points or areas). */
  routable?: boolean;
  points?: unknown[];
  areas?: unknown[];
  /** The name in every language it is published in; each one finds the OP. */
  names?: Record<string, string>;
}

export interface SearchEntry<T extends Searchable = Searchable> {
  item: T;
  name: string;
  words: string[];
  /** the OP's names in other languages, normalized */
  others: Array<{ name: string; words: string[] }>;
  uopid: string;
  /** stations (opType 10) rank before other OP types */
  station: boolean;
  routable: boolean;
}

export function isStation(type: string | undefined): boolean {
  return type === "10" || (type?.endsWith("/10") ?? false);
}

export function buildSearchIndex<T extends Searchable>(items: T[]): SearchEntry<T>[] {
  return items.map((item) => {
    const name = normalizeName(item.name);
    const others = [...new Set(Object.values(item.names ?? {}).map(normalizeName))].filter((n) => n && n !== name);
    return {
      item,
      name,
      words: name.split(" "),
      others: others.map((n) => ({ name: n, words: n.split(" ") })),
      uopid: item.uopid.toLowerCase(),
      station: isStation(item.type),
      routable: item.routable ?? ((item.points?.length ?? 0) > 0 || (item.areas?.length ?? 0) > 0),
    };
  });
}

/** Ranked OP search: exact name, exact code, name prefix, word prefix, substring. */
export function searchOps<T extends Searchable>(index: SearchEntry<T>[], query: string, limit = 8): T[] {
  const q = normalizeName(query);
  if (!q) return [];
  const code = query.trim().toLowerCase();
  const scored: Array<{ e: SearchEntry<T>; score: number }> = [];
  const nameScore = (n: { name: string; words: string[] }): number | undefined =>
    n.name === q ? 0 : n.name.startsWith(q) ? 2 : n.words.some((w) => w.startsWith(q)) ? 3 : n.name.includes(q) ? 4 : undefined;
  for (const e of index) {
    const byName = [e, ...e.others].map(nameScore).filter((s): s is number => s !== undefined);
    let score = Math.min(...byName, e.uopid === code ? 1 : e.uopid.startsWith(code) ? 4 : Infinity);
    if (score === Infinity) continue;
    if (!e.routable) score += 10;
    scored.push({ e, score });
  }
  scored.sort(
    (a, b) =>
      a.score - b.score ||
      Number(b.e.station) - Number(a.e.station) ||
      a.e.name.length - b.e.name.length ||
      a.e.name.localeCompare(b.e.name),
  );
  return scored.slice(0, limit).map((s) => s.e.item);
}

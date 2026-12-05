import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Finds UI text written straight into the code instead of going through t(): string literals that
 * read like English words for people ("Print / PDF", "Not published", "Line km"). A line can opt out
 * with a trailing `// i18n-ignore` comment (CSS, codes, developer errors).
 */
const TEXT = /^[A-Z][A-Za-z'’]*[ ,:]/;
const LITERAL = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
// contexts where even one capitalised word is UI text
const UI_CONTEXT = /(textContent|title|placeholder|ariaLabel|label)\s*[=:]\s*$|\bel\([^)]*,\s*$|createTextNode\($|append\($|setAttribute\("(aria-label|title|placeholder)",\s*$/;

export interface Hit {
  file: string;
  line: number;
  text: string;
}

export function scan(file: string, source: string): Hit[] {
  const hits: Hit[] = [];
  source.split("\n").forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*") || trimmed.startsWith("import ") || line.includes("i18n-ignore") || line.includes("console.")) return;
    for (const m of line.matchAll(LITERAL)) {
      const text = m[2]!.replace(/\$\{[^}]*\}/g, "x");
      if (!/[a-z]{2}/.test(text) || text.startsWith("<") || text.includes("--") || /^[a-z0-9_.:#\[\]-]+$/.test(text)) continue;
      const before = line.slice(0, m.index);
      const multiWord = TEXT.test(text);
      const single = /^[A-Z][A-Za-z]+$/.test(text) && UI_CONTEXT.test(before);
      if (multiWord || single) hits.push({ file, line: i + 1, text: m[2]! });
    }
  });
  return hits;
}

export function scanDir(dir: string, skip: (rel: string) => boolean): Hit[] {
  const out: Hit[] = [];
  const walk = (d: string, rel: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(join(d, e.name), r);
      else if (e.name.endsWith(".ts") && !skip(r)) out.push(...scan(r, readFileSync(join(d, e.name), "utf8")));
    }
  };
  walk(dir, "");
  return out;
}

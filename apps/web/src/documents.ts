import { parseDocuments } from "@routebook/routebook";

/** Links to RINF documents ("file name <url>" per line, as the snapshot keeps them), opened in a new tab.
 *  Only http(s) addresses become links: anything else from the data (javascript:, data:) stays text. */
export function documentLinks(value: string): HTMLElement {
  const box = document.createElement("small");
  box.className = "rb-docs";
  for (const d of parseDocuments(value)) {
    if (!/^https?:\/\//i.test(d.url)) {
      const span = document.createElement("span");
      span.textContent = d.name === "Document" ? d.url : d.name;
      box.append(span);
      continue;
    }
    const a = document.createElement("a");
    a.textContent = d.name;
    a.href = d.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    box.append(a);
  }
  return box;
}

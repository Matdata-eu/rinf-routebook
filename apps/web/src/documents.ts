import { parseDocuments } from "@routebook/routebook";

/** Links to RINF documents ("file name <url>" per line, as the snapshot keeps them), opened in a new tab. */
export function documentLinks(value: string): HTMLElement {
  const box = document.createElement("small");
  box.className = "rb-docs";
  for (const d of parseDocuments(value)) {
    const a = document.createElement("a");
    a.textContent = d.name;
    a.href = d.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    box.append(a);
  }
  return box;
}

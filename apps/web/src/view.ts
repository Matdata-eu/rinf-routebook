import { D2_GROUP_LABELS, D2_STATE_LABELS, PARAM_STATE_LABELS, RINF_GAPS, SERVICING_LABELS, d2Contents, platformText, tunnelDetailsText, type D2Group, type ParamState, type Routebook } from "@routebook/routebook";
import { gradientColor, kindLabel, qualityLabel, speedColor, stripRows } from "./strip.js";
import { routeCoverage } from "./line-strip-model.js";
import { documentLinks } from "./documents.js";
import { fmtNumber, t, tx } from "./i18n/index.js";
import type { TimetableEntry } from "./timetable.js";

const km = (m: number) => fmtNumber(m / 1000, 3);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Small inline SVG symbols, readable in print. */
function symbol(kind: string, data?: Record<string, unknown>): SVGSVGElement | HTMLElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("class", "sym");
  svg.setAttribute("aria-hidden", "true");
  const paths: Record<string, string> = {
    signal: `<line x1="10" y1="19" x2="10" y2="9" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="6" r="5" fill="var(--sig, #c0392b)" stroke="currentColor" stroke-width="1.2"/>`,
    switch: `<path d="M3 17 L10 10 L10 3 M10 10 L17 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
    tunnel: `<path d="M2 18 V10 A8 8 0 0 1 18 10 V18" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M6 18 V11 A4 4 0 0 1 14 11 V18" fill="var(--ink-muted)"/>`,
    kmPost: `<rect x="5" y="5" width="10" height="10" transform="rotate(45 10 10)" fill="var(--surface-raised)" stroke="currentColor" stroke-width="1.6"/>`,
    levelCrossing: `<path d="M4 4 L16 16 M16 4 L4 16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
    op: `<rect x="3" y="5" width="14" height="10" rx="2" fill="var(--ink)"/>`,
    origin: `<circle cx="10" cy="10" r="7" fill="var(--from)"/>`,
    destination: `<circle cx="10" cy="10" r="7" fill="var(--to)"/>`,
    speed: `<circle cx="10" cy="10" r="7.5" fill="#fff" stroke="#c0392b" stroke-width="2.5"/>`,
    gradient: `<path d="M2 16 L18 6 L18 16 Z" fill="var(--line-strong)"/>`,
    line: `<path d="M2 10 H18" stroke="var(--brand)" stroke-width="4"/>`,
    change: `<path d="M3 10 H17 M12 5 L17 10 L12 15" fill="none" stroke="var(--brand)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
    separation: `<path d="M2 6 H18" stroke="currentColor" stroke-width="1.6"/><path d="M7 3 V9 M13 3 V9" stroke="currentColor" stroke-width="2"/><path d="M8.5 12 L11.5 12 L9.5 15.5 L12 15.5 L8 19.5 L9.5 16.5 L7.5 16.5 Z" fill="var(--amber)"/>`,
    border: `<path d="M4 18 V3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M5 3 H16 L13 7 L16 11 H5 Z" fill="var(--brand-strong)"/>`,
    missing: `<path d="M10 2 L19 18 H1 Z" fill="var(--amber)" stroke="var(--amber-ink)" stroke-width="1.2"/><text x="10" y="16" font-size="10" font-weight="700" text-anchor="middle" fill="var(--on-amber)">!</text>`,
  };
  const signalColors: Record<string, string> = {
    home: "#c0392b", exit: "#8e44ad", block: "#27ae60", intermediate: "#e67e22", shunting: "#7f8c8d", distant: "#f1c40f",
  };
  svg.innerHTML = paths[kind] ?? `<circle cx="10" cy="10" r="4" fill="#666"/>`;
  if (kind === "signal") svg.style.setProperty("--sig", signalColors[String(data?.signalType)] ?? "#c0392b");
  return svg;
}

/** What a separation asks of the driver: its length, open the breaker, lower the pantograph. */
export function separationNotes(data: Record<string, unknown> | undefined): string[] {
  const out: string[] = [];
  if (typeof data?.length === "number") out.push(t("sep.length", { m: fmtNumber(data.length) }));
  if (data?.switchOffBreaker === true) out.push(t("sep.breaker"));
  if (data?.pantographLowered === true) out.push(t("sep.pantograph"));
  if (data?.changeSupplySystem === true) out.push(t("sep.supply"));
  return out;
}

export interface StripOptions {
  hiddenKinds: Set<string>;
  onSelect: (index: number) => void;
  /** times at the operational points, shown on their rows */
  times?: TimetableEntry[];
  timeText?: (ms: number | undefined) => string;
}

/** The time on a timetable row: "a 08:15 d 08:16" at a stop, the passing time otherwise. */
export function timeLabel(entry: TimetableEntry, text: (ms: number | undefined) => string): string {
  if (!entry.stop) return text(entry.pass);
  return [
    entry.arrival !== undefined ? t("rb.arrival", { time: text(entry.arrival) }) : "",
    entry.departure !== undefined ? t("rb.departure", { time: text(entry.departure) }) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}


const COVERAGE_STATES: ParamState[] = ["value", "notApplicable", "notYetAvailable", "notPublished", "noTrack"];

/** How much of the route each section parameter is known for, and why it is not. */
function coverageBox(rb: Routebook): HTMLDetailsElement {
  const box = el("details", "rb-coverage");
  const rows = routeCoverage(rb);
  // declared: a value or "not applicable" on (nearly) all of the route; short stretches off the RINF tracks don't count against it
  const known = rows.filter((r) => r.shares.value + r.shares.notApplicable >= 0.95).length;
  box.append(el("summary", undefined, t("cov.summary", { known, total: rows.length })));
  const legend = el("div", "cov-legend");
  for (const st of COVERAGE_STATES) {
    const s = el("span");
    s.append(el("i", `cov-sw st-${st}`), document.createTextNode(tx(PARAM_STATE_LABELS[st])));
    legend.append(s);
  }
  const table = el("div", "cov-rows");
  for (const r of rows) {
    const row = el("div", "cov-row");
    row.append(el("span", "cov-label", r.label));
    const bar = el("span", "cov-bar");
    const parts: string[] = [];
    for (const st of COVERAGE_STATES) {
      const share = r.shares[st];
      if (share < 0.0005) continue;
      const seg = el("i", `st-${st}`);
      seg.style.width = `${share * 100}%`;
      bar.append(seg);
      parts.push(`${tx(PARAM_STATE_LABELS[st])} ${Math.round(share * 100)}%`);
    }
    bar.title = parts.join(", ");
    row.append(bar, el("span", "cov-pct", `${Math.round((r.shares.value + r.shares.notApplicable) * 100)}%`));
    table.append(row);
  }
  box.append(legend, table, el("p", "cov-note", t("cov.note")));
  return box;
}

/**
 * TSI OPE Appendix D2, element by element: shown, partly published, what the IM declares where there
 * is no value, none on this route, not in Routebook yet, or not in RINF.
 */
export function d2Box(rb: Pick<Routebook, "items" | "stretches" | "length">): HTMLDetailsElement {
  const box = el("details", "rb-d2");
  const rows = d2Contents(rb);
  const covered = rows.filter((r) => r.state === "shown" || r.state === "none").length;
  box.append(el("summary", undefined, t("d2.summary", { covered, total: rows.length })));
  const gapReason = new Map(RINF_GAPS.map((g) => [g.field, g.reason]));
  const groups = new Map<D2Group, typeof rows>();
  for (const r of rows) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
  for (const [group, items] of groups) {
    box.append(el("h4", "d2-group", tx(D2_GROUP_LABELS[group])));
    const list = el("ul", "d2-rows");
    for (const r of items) {
      const li = el("li", `d2-row d2-${r.state}`);
      li.dataset.d2 = r.id;
      const text = el("span", "d2-text");
      text.append(el("span", "d2-id", r.id), document.createTextNode(` ${tx(r.title)}`));
      const notes: string[] = [];
      if (r.shares) {
        notes.push(
          (Object.keys(r.shares) as ParamState[])
            .filter((st) => r.shares![st] >= 0.0005)
            .map((st) => `${tx(PARAM_STATE_LABELS[st])} ${Math.round(r.shares![st] * 100)}%`)
            .join(", "),
        );
      }
      if (r.state === "later" && r.source.type === "later") notes.push(t("d2.later"));
      if (r.state === "later" && r.source.type !== "later") notes.push(t("d2.oldBundle"));
      if (r.source.type === "gap") notes.push(tx(gapReason.get(r.source.field) ?? ""));
      if (r.note) notes.push(tx(r.note));
      const kept = notes.filter(Boolean);
      if (kept.length) text.append(el("small", undefined, kept.join(" · ")));
      li.append(text, el("span", `d2-state d2-st-${r.state}`, tx(D2_STATE_LABELS[r.state])));
      list.append(li);
    }
    box.append(list);
  }
  box.append(el("p", "cov-note", t("d2.note")));
  return box;
}

/** Render the routebook header, gap list and the vertical strip into `root`. */
export function renderRoutebook(root: HTMLElement, rb: Routebook, opts: StripOptions): void {
  root.replaceChildren();

  const head = el("header", "rb-head");
  const title = el("h2", "rb-title", `${rb.from.name} → ${rb.to.name}`);
  const sub = el(
    "p",
    "rb-sub",
    t("rb.sub", {
      km: fmtNumber(rb.length / 1000, 1),
      items: rb.items.length,
      from: t(rb.endpointModes.from === "point" ? "rb.endpoint.point" : "rb.endpoint.area"),
      to: t(rb.endpointModes.to === "point" ? "rb.endpoint.point" : "rb.endpoint.area"),
    }),
  );
  const printBtn = el("button", "btn", t("rb.print"));
  printBtn.type = "button";
  printBtn.addEventListener("click", () => window.print());
  head.append(title, sub, printBtn);

  const gaps = el("details", "rb-gaps");
  gaps.open = false;
  gaps.append(el("summary", undefined, t("rb.gaps", { count: rb.gaps.length })));
  const gl = el("ul");
  for (const g of rb.gaps) {
    const li = el("li");
    li.append(el("strong", undefined, g.field), document.createTextNode(`: ${tx(g.reason)}`));
    gl.append(li);
  }
  gaps.append(gl);

  const legend = el("div", "rb-legend");
  for (const q of ["rinf", "derived", "approximate", "missing"] as const) {
    const l = qualityLabel(q);
    const entry = el("span");
    entry.append(el("span", `q q-${q}`, l.short), document.createTextNode(l.title));
    legend.append(entry);
  }

  const strip = el("ol", "rb-strip");
  strip.setAttribute("aria-label", t("rb.aria"));
  const cols = el("li", "rb-row rb-cols");
  cols.setAttribute("aria-hidden", "true");
  const colTexts = [["c-dist", t("rb.col.km")], ["c-speed", t("rb.col.speed")], ["c-grad", t("rb.col.gradient")], ["c-km", t("rb.col.lineKm")], ["c-sym", ""], ["c-label", t("rb.col.item")], ["c-q", t("rb.col.quality")]];
  for (const [c, text] of colTexts) cols.append(el("span", c, text));
  strip.append(cols);

  const timesByIndex = new Map((opts.times ?? []).map((t) => [t.index, t]));
  for (const row of stripRows(rb)) {
    const { item } = row;
    if (opts.hiddenKinds.has(item.kind)) continue;
    const li = el("li", `rb-row kind-${item.kind} q-${item.quality}`);
    li.tabIndex = 0;
    li.dataset.index = String(row.index);
    if (item.kind === "line") {
      li.classList.add("rb-linechange");
    }

    li.append(el("span", "c-dist", km(item.distance)));

    const sp = el("span", `c-speed band${row.speedMissing ? " band-missing" : ""}`, row.speedChanged ? (row.speed !== undefined ? String(row.speed) : "?") : "");
    sp.style.background = row.speedMissing ? "" : speedColor(row.speed);
    li.append(sp);

    const gr = el(
      "span",
      "c-grad band",
      row.gradientChanged && row.gradient !== undefined ? `${row.gradient > 0 ? "+" : ""}${fmtNumber(row.gradient, 1)}` : "",
    );
    gr.style.background = gradientColor(row.gradient);
    li.append(gr);

    li.append(el("span", "c-km", item.km !== undefined ? fmtNumber(item.km, 3) : "–"));

    const sym = el("span", "c-sym");
    sym.append(symbol(item.kind, item.data));
    sym.title = kindLabel(item.kind);
    li.append(sym);

    const label = el("span", "c-label");
    const lbl = el("span", "lbl", item.label ?? kindLabel(item.kind));
    // names as the IM publishes them: their language for screen readers, and no browser translation
    if (typeof item.data?.nameLang === "string") lbl.lang = item.data.nameLang;
    if (item.kind === "origin" || item.kind === "op" || item.kind === "destination") lbl.translate = false;
    label.append(lbl);
    const extra: string[] = [];
    if (item.kind === "signal" && item.data?.signalType) extra.push(String(item.data.signalType));
    if (item.kind === "signal" && typeof item.data?.dangerPoint === "number") extra.push(t("rb.dangerPoint", { m: fmtNumber(Math.round(item.data.dangerPoint as number)) }));
    if (Array.isArray(item.data?.platforms)) extra.push(t("rb.platforms", { list: (item.data.platforms as Parameters<typeof platformText>[0][]).map(platformText).join("; ") }));
    if (Array.isArray(item.data?.servicing)) extra.push(t("rb.servicing", { list: (item.data.servicing as Array<keyof typeof SERVICING_LABELS>).map((s) => tx(SERVICING_LABELS[s])).join(", ") }));
    if (item.kind === "tunnel" && item.data?.boundary) extra.push(String(item.data.boundary));
    if (item.kind === "tunnel" && typeof item.data?.length === "number") extra.push(t("sep.length", { m: fmtNumber(Math.round(item.data.length as number)) }));
    const tunnelDetails = item.kind === "tunnel" ? (item.data?.details as Record<string, string> | undefined) : undefined;
    if (tunnelDetails && item.data?.boundary !== "exit") {
      const text = tunnelDetailsText(tunnelDetails);
      if (text) extra.push(text);
    }
    if (item.kind === "op" && item.data?.reference === "area-entry") extra.push(t("rb.areaEntry"));
    if (item.kind === "missing") {
      const state = item.data?.state as ParamState | undefined;
      extra.push(state && state !== "notPublished" ? t("rb.declared", { state: tx(PARAM_STATE_LABELS[state]) }) : item.note ? tx(item.note) : t("rb.noData"));
    }
    if (item.kind === "border") extra.push(t("rb.borderDerived"));
    if (item.kind === "separation") extra.push(...separationNotes(item.data));
    if (extra.length) label.append(el("small", undefined, extra.join(" · ")));
    if (tunnelDetails?.doc && item.data?.boundary !== "exit") label.append(documentLinks(tunnelDetails.doc));
    const time = timesByIndex.get(row.index);
    if (time) label.append(el("span", `rb-time${time.stop ? " stop" : ""}`, timeLabel(time, opts.timeText ?? String)));
    li.append(label);

    const quality = qualityLabel(item.quality);
    const q = el("span", `c-q q q-${item.quality}`, quality.short);
    q.title = quality.title + (item.note ? ` — ${tx(item.note)}` : "");
    li.append(q);

    li.addEventListener("click", () => opts.onSelect(row.index));
    li.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        opts.onSelect(row.index);
      }
    });
    strip.append(li);
  }

  root.append(head, legend, gaps, d2Box(rb), ...(rb.stretches?.length ? [coverageBox(rb)] : []), strip);
}

export function markSelected(root: HTMLElement, index: number): void {
  root.querySelectorAll(".rb-row.selected").forEach((e) => e.classList.remove("selected"));
  root.querySelector(`.rb-row[data-index="${index}"]`)?.classList.add("selected");
}

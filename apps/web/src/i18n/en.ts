/**
 * The English message catalogue: the source every other language translates. Keys are dotted by
 * screen; values may hold {name} placeholders. A key missing in another language falls back to this.
 */
export const en = {
  "lang.label": "Language",
  "lang.title": "Language of the app and of the RINF code lists",
  "lang.dataNote": "Names and texts the infrastructure manager publishes in one language only are shown as published.",

  // item kinds and data quality
  "kind.origin": "Origin",
  "kind.destination": "Destination",
  "kind.op": "Operational point",
  "kind.border": "Infrastructure manager change",
  "kind.line": "Line",
  "kind.change": "Section parameter change",
  "kind.speed": "Speed",
  "kind.gradient": "Gradient",
  "kind.tunnel": "Tunnel",
  "kind.separation": "Phase / system separation",
  "kind.signal": "Signal",
  "kind.switch": "Switch",
  "kind.kmPost": "Km post",
  "kind.levelCrossing": "Level crossing",
  "kind.missing": "Missing data",
  "quality.rinf": "From RINF",
  "quality.derived": "Derived from RINF data",
  "quality.approximate": "Approximate position or value",
  "quality.missing": "Not available in RINF",

  // line strip bands and section parameters
  "band.speed": "km/h",
  "band.energy": "Energy",
  "band.classB": "Class B",
  "param.speed": "Maximum speed",
  "param.speedTrack": "Maximum speed (track)",

  // routebook panel
  "rb.print": "Print / PDF",
  "rb.aria": "Routebook",
  "rb.sub": "{km} km · {items} items · start: OP {from}, end: OP {to}",
  "rb.endpoint.point": "centre",
  "rb.endpoint.area": "area edge",
  "rb.gaps": "Not available in RINF ({count}), shown as placeholders",
  "rb.col.km": "km",
  "rb.col.speed": "km/h",
  "rb.col.gradient": "‰",
  "rb.col.lineKm": "Line km",
  "rb.col.item": "Item",
  "rb.col.quality": "Q",
  "rb.areaEntry": "area entry",
  "rb.borderDerived": "border link derived by Routebook",
  "rb.declared": "{state} (declared in RINF)",
  "rb.noData": "no data in RINF",
  "rb.platforms": "Platforms: {list}",
  "rb.servicing": "Servicing: {list}",
  "rb.dangerPoint": "danger point {m} m",
  "rb.arrival": "arr {time}",
  "rb.departure": "dep {time}",
  "sep.length": "{m} m",
  "sep.breaker": "switch off the main breaker",
  "sep.pantograph": "lower the pantograph",
  "sep.supply": "supply system changes",
  "cov.summary": "Section parameters on this route: {known} of {total} declared",
  "cov.note": "Share of the route length. Not applicable and not yet available are declared by the infrastructure manager in RINF; not published means RINF says nothing. Open the Strip view and click a section for the details.",
  "d2.summary": "Route book contents (TSI OPE D2): {covered} of {total} covered",
  "d2.later": "RINF has it; Routebook will show it in a later version",
  "d2.oldBundle": "This dataset was fetched before Routebook read section parameters",
  "d2.note": "Appendix D2 of the TSI OPE (Reg. (EU) 2019/773) lists what the infrastructure manager provides for the route book. Not applicable and not yet available are declared by the IM in RINF; not published means RINF says nothing. None on this route means Routebook reads it and RINF lists none here.",
} as const;

export type MessageKey = keyof typeof en;
/** A translation: messages by key, and data texts by "=<English text>" (see tx). */
export type Catalogue = Partial<Record<MessageKey, string>> & Record<`=${string}`, string>;

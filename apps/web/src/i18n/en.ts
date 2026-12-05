/**
 * The English message catalogue: the source every other language translates. Keys are dotted by
 * screen; values may hold {name} placeholders. A key missing in another language falls back to this.
 */
export const en = {
  "lang.label": "Language",
  "lang.title": "Language of the app and of the RINF code lists",
  "lang.dataNote": "Names and texts the infrastructure manager publishes in one language only are shown as published.",
} as const;

export type MessageKey = keyof typeof en;
export type Catalogue = Partial<Record<MessageKey, string>>;

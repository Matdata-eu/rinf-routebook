/**
 * The English texts of the shared packages that the web app shows through tx(): a translation
 * gives them under the key "=<English text>". Used by the checks on the locale files and by
 * `pnpm i18n:template`, which lists what a translator has to do.
 */
import { D2_ELEMENTS, D2_GROUP_LABELS, D2_STATE_LABELS, PARAMS, PARAM_STATE_LABELS, RINF_GAPS, SERVICING_LABELS } from "@routebook/routebook";

export function packageTexts(): string[] {
  const texts = [
    ...PARAMS.map((p) => p.label),
    ...Object.values(PARAM_STATE_LABELS),
    ...Object.values(D2_GROUP_LABELS),
    ...Object.values(D2_STATE_LABELS),
    ...D2_ELEMENTS.flatMap((r) => [r.title, r.note ?? ""]),
    ...RINF_GAPS.map((g) => g.reason),
    ...Object.values(SERVICING_LABELS),
  ];
  return [...new Set(texts.filter(Boolean))];
}

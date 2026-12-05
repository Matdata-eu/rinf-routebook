import type { Routebook, RoutebookItem } from "@routebook/routebook";
import { t } from "./i18n/index.js";

/**
 * Turns routebook items into strip rows: the speed and gradient in force are
 * carried forward so each row can show the bands, like a printed routebook.
 * Pure (no DOM) so it can be unit tested.
 */
export interface StripRow {
  item: RoutebookItem;
  index: number;
  speed?: number;
  speedMissing: boolean;
  speedChanged: boolean;
  gradient?: number;
  gradientChanged: boolean;
  line?: string;
}

export function stripRows(rb: Routebook): StripRow[] {
  let speed: number | undefined;
  let speedMissing = false;
  let gradient: number | undefined;
  let line: string | undefined;
  return rb.items.map((item, index) => {
    let speedChanged = false, gradientChanged = false;
    if (item.kind === "speed") {
      speed = item.data?.speed as number;
      speedMissing = false;
      speedChanged = true;
    } else if (item.kind === "missing" && item.data?.field === "speed") {
      speed = undefined;
      speedMissing = true;
      speedChanged = true;
    } else if (item.kind === "gradient") {
      gradient = item.data?.gradient as number;
      gradientChanged = true;
    } else if (item.kind === "line") {
      line = item.label;
    }
    return {
      item,
      index,
      ...(speed !== undefined ? { speed } : {}),
      speedMissing,
      speedChanged,
      ...(gradient !== undefined ? { gradient } : {}),
      gradientChanged,
      ...(line !== undefined ? { line } : {}),
    };
  });
}

/** Band colour for a speed (km/h): darker = faster. */
export function speedColor(v: number | undefined): string {
  if (v === undefined) return "transparent";
  const t = Math.max(0, Math.min(1, (v - 20) / 190));
  return `hsl(212 70% ${88 - t * 50}%)`;
}

/** Band colour for a gradient (‰): red uphill, blue downhill. */
export function gradientColor(g: number | undefined): string {
  if (g === undefined) return "transparent";
  const t = Math.min(1, Math.abs(g) / 25);
  if (Math.abs(g) < 0.5) return "hsl(0 0% 90%)";
  return g > 0 ? `hsl(40 90% ${92 - t * 40}%)` : `hsl(200 70% ${92 - t * 40}%)`;
}

const KINDS = ["origin", "destination", "op", "border", "line", "change", "speed", "gradient", "tunnel", "separation", "signal", "switch", "kmPost", "levelCrossing", "missing"] as const;

/** The item kinds the routebook shows, in their usual order. */
export const ITEM_KINDS: readonly string[] = KINDS;

/** The name of an item kind, in the user's language. */
export function kindLabel(kind: string): string {
  return (KINDS as readonly string[]).includes(kind) ? t(`kind.${kind as (typeof KINDS)[number]}`) : kind;
}

const QUALITY_SHORT: Record<RoutebookItem["quality"], string> = { rinf: "R", derived: "D", approximate: "≈", missing: "!" };

/** The quality letter of an item and its explanation, in the user's language. */
export function qualityLabel(q: RoutebookItem["quality"]): { short: string; title: string } {
  return { short: QUALITY_SHORT[q], title: t(`quality.${q}`) };
}

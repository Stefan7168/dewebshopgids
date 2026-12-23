// "Waarom deze score": all five parts of the score in a fixed order, with what each part measures
// and the points shown for it. Built on earnedSubScores(), so it keeps the evidence rules
// (CLAUDE.md section 4): quotes only for points earned, negative inferences never named.
import {
  FOCUS_POINTS,
  IDENTITY_POINTS,
  KEURMERK_FLOOR,
  MAKER_POINTS,
  MAX_POINTS,
  ORIGIN_POINTS,
  SCALE_FULL_BELOW,
  SCALE_ZERO_AT,
} from "@/lib/scoring/weights";
import type { EarnedSubScore, Evidence, SubScoreKey } from "./evidence-rules";

const ORDER: SubScoreKey[] = ["maker", "focus", "identity", "scale", "origin"];

/** What each part measures, built from the live weights so it cannot drift from the maths. */
export const SUB_SCORE_HELP: Record<SubScoreKey, string> = {
  maker: `Maakt de shop zelf (${MAKER_POINTS.own_production} punten) of verkoopt hij een eigen merk (${MAKER_POINTS.brand_owner})?`,
  focus: `Hoe smal is het aanbod? Eén niche ${FOCUS_POINTS.single_niche}, een paar verwante productgroepen ${FOCUS_POINTS.few_related}, breed ${FOCUS_POINTS.broad}.`,
  identity: `Noemt de site wie de eigenaar is (${IDENTITY_POINTS.has_named_owner}), een adres (${IDENTITY_POINTS.has_address}) en een KvK-nummer (${IDENTITY_POINTS.has_kvk})?`,
  scale: `Volle punten onder ${SCALE_FULL_BELOW} producten, aflopend tot 0 vanaf ${SCALE_ZERO_AT.toLocaleString("nl-NL")}.`,
  origin: `Handgemaakt (${ORIGIN_POINTS.handmade}), eigen atelier (${ORIGIN_POINTS.own_atelier}), gemaakt in Nederland (${ORIGIN_POINTS.made_in_nl}) of in de EU (${ORIGIN_POINTS.made_in_eu}).`,
};

export type BreakdownRow = { key: SubScoreKey; max: number; help: string; points: number | null; evidence: Evidence[] };
export type Breakdown = { rows: BreakdownRow[]; shownSum: number; note: "keurmerk_floor" | "other" | null };

/**
 * One row per part. `points` is null when no points are shown for that part. `note` explains a
 * total that differs from the shown sum: the public keurmerk floor by name, anything else only
 * as a pointer to the method page, so an internal cap is never spelled out per shop.
 */
export function scoreBreakdown(total: number, earned: EarnedSubScore[], keurmerkVerified: boolean): Breakdown {
  const byKey = new Map(earned.map((e) => [e.key, e]));
  const rows = ORDER.map((key) => {
    const e = byKey.get(key);
    return { key, max: MAX_POINTS[key], help: SUB_SCORE_HELP[key], points: e ? e.points : null, evidence: e?.evidence ?? [] };
  });
  const shownSum = rows.reduce((n, r) => n + (r.points ?? 0), 0);
  const note = shownSum === total ? null : keurmerkVerified && total === KEURMERK_FLOOR && shownSum < total ? "keurmerk_floor" : "other";
  return { rows, shownSum, note };
}

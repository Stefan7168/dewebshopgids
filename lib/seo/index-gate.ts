// Which pages Google may index (indexing plan 2026-12-23, https://claude.ai/artifact/7rRsZ6AwBJN3KY2MFTg8yY).
// Publishing and indexing are separate: a page can be live for visitors and still be noindex.
// One rule set for the pages and the sitemap. Pure, so unit tested. Every rule fails closed.
import type { Metadata } from "next";

/** index_settings.stage. 0 = nothing indexable (the default until Stefan moves it). */
export type IndexStage = 0 | 1 | 2 | 3 | 4;

export function toStage(v: unknown): IndexStage {
  const n = Number(v);
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : 0;
}

/**
 * New shop pages that may become indexable per week, and in total for the stage (stage table in the plan).
 * Stage 1: up to 50 pages for the whole stage. Stage 4: no cap. index_settings.weekly_cap overrides the weekly number.
 */
export const STAGE_CAPS: Record<IndexStage, { weekly: number; total: number }> = {
  0: { weekly: 0, total: 0 },
  1: { weekly: 50, total: 50 },
  2: { weekly: 25, total: Infinity },
  3: { weekly: 50, total: Infinity },
  4: { weekly: Infinity, total: Infinity },
};

/** How many more shops the publish job may mark indexable now. */
export function shopsToMark(stage: IndexStage, override: number | null, markedThisWeek: number, markedTotal: number): number {
  const cap = STAGE_CAPS[stage];
  const weekly = override ?? cap.weekly;
  return Math.max(0, Math.min(weekly - markedThisWeek, cap.total - markedTotal));
}

/** The minimum evidence a shop page needs before it may be indexed. */
export const MIN_EARNED_QUOTES = 2;

/** robots value for a page that is live but not for Google: links are still followed. */
export const NOINDEX: NonNullable<Metadata["robots"]> = { index: false, follow: true };

/** undefined (the default: indexable) when allowed, NOINDEX otherwise. */
export function robotsFor(allowed: boolean): Metadata["robots"] {
  return allowed ? undefined : NOINDEX;
}

/** Home and the trust pages (/over, /hoe-wij-beoordelen, /privacy, ...). */
export const staticIndexable = (stage: IndexStage) => stage >= 1;

/** A shop page: published (not disputed), a score number, and marked by the publish job's gate and cap. */
export function shopIndexable(
  stage: IndexStage,
  s: { status?: string | null; score: number | null; score_label?: string | null; indexable_since?: string | null },
): boolean {
  return stage >= 1 && s.status === "published" && s.score !== null && !s.score_label && !!s.indexable_since;
}

/** Category pages, on top of the 15-shop and hidden-category rules: Wonen first, other main categories from stage 2. */
export const categoryStageOk = (stage: IndexStage, rootSlug: string | null) => stage >= 2 || (stage === 1 && rootSlug === "wonen");

/** Keurmerk pages, on top of the 15-shop rule. */
export const keurmerkStageOk = (stage: IndexStage) => stage >= 2;

/** /beste lists, on top of their own rules. */
export const besteStageOk = (stage: IndexStage) => stage >= 3;

/** A gids issue: stage 3, a person approved it for Google, never a fallback issue. */
export function guideIndexable(stage: IndexStage, g: { status: string; index_approved_at?: string | null }): boolean {
  return stage >= 3 && g.status !== "fallback" && !!g.index_approved_at;
}

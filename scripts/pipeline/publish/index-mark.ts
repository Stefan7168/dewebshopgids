// Index gate, nightly step of the publish job (indexing plan 2026-12-23, migration 0028).
// Publishing makes a page live; this decides which live shop pages Google may index. A shop is
// marked (shops.indexable_since) only when it has a score number and at least MIN_EARNED_QUOTES
// verified quotes behind earned points, and only up to the stage's weekly cap. Most evidence first,
// then oldest published. Stage 0 (the default) marks nothing. Runs as the `pipeline` role.
import type { Sql } from "../../../agents/shared/audit";
import { earnedSubScores, type SignalRow } from "../../../lib/shops/evidence-rules";
import { MAX_POINTS } from "../../../lib/scoring/weights";
import { MIN_EARNED_QUOTES, shopsToMark, toStage } from "../../../lib/seo/index-gate";

type Candidate = { id: string; slug: string; first_published_at: Date | null; sub_scores: Record<string, unknown> | null };

/** Verified quotes the shop page would show (only for points earned). */
export function earnedQuoteCount(subScores: Record<string, unknown> | null, signals: SignalRow[]): number {
  if (!subScores) return 0;
  return earnedSubScores(subScores, MAX_POINTS, signals).reduce((n, e) => n + e.evidence.length, 0);
}

const time = (d: Date | null) => d?.getTime() ?? Number.MAX_SAFE_INTEGER;

/** Pick which candidates to mark: enough quotes, most quotes first, then oldest published. */
export function pickToMark<T extends { quotes: number; first_published_at: Date | null }>(rows: T[], room: number): T[] {
  return rows
    .filter((r) => r.quotes >= MIN_EARNED_QUOTES)
    .sort((a, b) => b.quotes - a.quotes || time(a.first_published_at) - time(b.first_published_at))
    .slice(0, Math.max(0, room));
}

export async function markIndexable(sql: Sql): Promise<{ summary: string; slugs: string[] }> {
  const [{ ready }] = await sql<{ ready: boolean }[]>`select to_regclass('public.index_settings') is not null as ready`;
  if (!ready) return { summary: "index gate: migration 0028 not applied, nothing marked", slugs: [] };
  const [settings] = await sql<{ stage: number; weekly_cap: number | null }[]>`select stage, weekly_cap from public.index_settings`;
  const stage = toStage(settings?.stage);
  const [counts] = await sql<{ week: number; total: number }[]>`
    select count(*) filter (where indexable_since >= date_trunc('week', now()))::int as week, count(*)::int as total
    from public.shops where indexable_since is not null`;
  const room = shopsToMark(stage, settings?.weekly_cap ?? null, counts.week, counts.total);
  if (room <= 0) return { summary: `index gate: stage ${stage}, cap reached or 0, nothing marked`, slugs: [] };

  const candidates = await sql<Candidate[]>`
    with latest as (
      select distinct on (shop_id) shop_id, sub_scores from public.scores order by shop_id, created_at desc
    )
    select s.id, s.slug, s.first_published_at, l.sub_scores
    from public.shops s left join latest l on l.shop_id = s.id
    where s.status = 'published' and s.indexable_since is null and s.score is not null and s.score_label is null`;
  // One read for every candidate's verified quotes of its newest score (was one query per shop).
  const signalRows = candidates.length
    ? await sql<(SignalRow & { shop_id: string })[]>`
        with latest as (
          select distinct on (shop_id) shop_id, run_id from public.scores order by shop_id, created_at desc
        )
        select g.shop_id, g.signal_key, g.value_bool, g.evidence_quote, g.evidence_url, g.quote_verified
        from public.shop_signals g join latest l on l.shop_id = g.shop_id and l.run_id = g.run_id
        where g.shop_id = any(${candidates.map((c) => c.id)}::uuid[]) and g.source = 'llm' and g.quote_verified`
    : [];
  const signalsByShop = new Map<string, SignalRow[]>();
  for (const r of signalRows) signalsByShop.set(r.shop_id, [...(signalsByShop.get(r.shop_id) ?? []), r]);
  const rows = candidates.map((c) => ({ ...c, quotes: earnedQuoteCount(c.sub_scores, signalsByShop.get(c.id) ?? []) }));
  const pick = pickToMark(rows, room);
  if (pick.length) await sql`update public.shops set indexable_since = now() where id = any(${pick.map((p) => p.id)}::uuid[])`;
  const thin = rows.filter((r) => r.quotes < MIN_EARNED_QUOTES).length;
  return {
    summary: `index gate: stage ${stage}, marked ${pick.length} of ${rows.length} candidates (room ${room}); ${thin} have fewer than ${MIN_EARNED_QUOTES} earned quotes`,
    slugs: pick.map((p) => p.slug),
  };
}

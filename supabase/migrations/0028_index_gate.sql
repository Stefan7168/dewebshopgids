-- 0028: publishing and Google indexing become two separate switches (indexing plan, 2026-12-23,
-- https://claude.ai/artifact/7rRsZ6AwBJN3KY2MFTg8yY). Nothing becomes indexable by this migration.
--
-- 1. index_settings.stage (0 to 4) says which page types may be indexed. 0 = nothing.
--    index_settings.weekly_cap, when set, overrides the stage's weekly cap (0 = hold).
-- 2. shops.indexable_since: set by the nightly publish job (pipeline role) for at most the weekly cap
--    of shops that pass the gate (score, 2+ earned quotes). Null = noindex and out of the sitemap.
-- 3. AI descriptions become drafts: the scoring step writes description_draft_nl, a person approves it
--    in /admin/beschrijvingen, and only then is it copied to description_nl (the public column).
-- 4. shops.data_changed_at moves only when a shown fact changes, for an honest sitemap lastmod.
-- 5. guide_issues.index_approved_at: a person approves a gids issue for Google in /admin/gids.
-- Additive only.

-- 1. Stage switch -------------------------------------------------------------------
-- Its own one-row table, so agent_settings stays closed to the public site.
create table public.index_settings (
  id boolean primary key default true check (id),
  stage smallint not null default 0 check (stage between 0 and 4),
  -- Null = the stage's own cap. 0 = hold (rollback level 1): no new shop becomes indexable.
  weekly_cap integer check (weekly_cap >= 0),
  updated_by text not null default current_user,
  updated_at timestamptz not null default now()
);
create trigger index_settings_set_updated_at before update on public.index_settings
  for each row execute function public.set_updated_at();
insert into public.index_settings (stage, updated_by) values (0, 'migration');

alter table public.index_settings enable row level security;
revoke all on public.index_settings from anon, authenticated;
grant select (stage) on public.index_settings to anon, authenticated;
create policy index_settings_public_read on public.index_settings for select to anon, authenticated using (true);
-- The publish job reads the stage and the cap. Changes come from /admin (service role) or the SQL editor.
grant select on public.index_settings to pipeline;
create policy index_settings_pipeline_read on public.index_settings for select to pipeline using (true);

-- 2. to 4. Shops ---------------------------------------------------------------------
alter table public.shops
  add column indexable_since timestamptz,
  add column description_draft_nl text check (char_length(description_draft_nl) <= 600),
  add column description_reviewed_at timestamptz,
  add column data_changed_at timestamptz not null default now();

-- Existing AI text was never reviewed: move it to the draft, unless a person already approved it
-- (an owner edit or a description correction).
update public.shops s set description_draft_nl = s.description_nl, description_nl = null
where s.description_nl is not null
  and not exists (select 1 from public.shop_edits e where e.shop_id = s.id and e.status = 'approved')
  and not exists (select 1 from public.fact_overrides f where f.shop_id = s.id and f.fact = 'beschrijving' and f.status <> 'revoked');

create or replace function public.shops_data_changed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.name, new.domain, new.category_id, new.product_count_est, new.domain_first_seen, new.keurmerk,
      new.keurmerk_status, new.price_level, new.has_physical_store, new.store_city, new.ships_from_country,
      new.score, new.score_label, new.description_nl, new.status, new.verified_badge_until)
     is distinct from
     (old.name, old.domain, old.category_id, old.product_count_est, old.domain_first_seen, old.keurmerk,
      old.keurmerk_status, old.price_level, old.has_physical_store, old.store_city, old.ships_from_country,
      old.score, old.score_label, old.description_nl, old.status, old.verified_badge_until) then
    new.data_changed_at = now();
  end if;
  return new;
end;
$$;
create trigger shops_data_changed_at before update on public.shops
  for each row execute function public.shops_data_changed_at();

-- A shop that leaves the public site loses its index mark; it must pass the gate again.
create or replace function public.shops_clear_indexable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'published' then
    new.indexable_since = null;
  end if;
  return new;
end;
$$;
create trigger shops_clear_indexable before update of status on public.shops
  for each row execute function public.shops_clear_indexable();

grant select (indexable_since, data_changed_at) on public.shops to anon, authenticated;

-- New columns appended at the end, as `create or replace view` requires.
create or replace view public.shops_public with (security_invoker = true) as
  select
    id, slug, name, domain, category_id, platform, product_count_est, domain_first_seen,
    keurmerk, keurmerk_status, affiliate_available, price_level, has_physical_store,
    store_city, ships_from_country, score, score_version, score_label,
    description_nl, verified_badge_until, updated_at, status, indexable_since, data_changed_at
  from public.shops
  where status in ('published', 'disputed');

-- 5. Gids -----------------------------------------------------------------------------
alter table public.guide_issues
  add column index_approved_at timestamptz,
  add column index_approved_by text;
grant select (index_approved_at) on public.guide_issues to anon, authenticated;
create or replace view public.guides_public with (security_invoker = true) as
  select id, iso_year, iso_week, slug, title_nl, intro_nl, body_md, shop_ids, status, published_at, index_approved_at
  from public.guide_issues
  where status in ('published', 'sent', 'fallback');

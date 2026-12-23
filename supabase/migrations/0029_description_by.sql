-- 0029: who wrote the public shop description, so the page can say how it was made (indexing plan
-- 2026-12-23, Google's "Who, How, Why"). 'ai' = an AI summary of the shop's own site that a person
-- approved in /admin/beschrijvingen; 'owner' = the shop's own text, approved there too. Null = say
-- nothing. A description changed without setting description_by (for example a correction after a
-- dispute) resets it to null, so the line can never describe text it does not belong to. Additive only.

alter table public.shops
  add column description_by text check (description_by in ('ai', 'owner'));

update public.shops s set description_by = 'owner'
where s.description_nl is not null
  and exists (select 1 from public.shop_edits e where e.shop_id = s.id and e.status = 'approved');

create or replace function public.shops_description_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.description_nl is distinct from old.description_nl and new.description_by is not distinct from old.description_by then
    new.description_by = null;
  end if;
  return new;
end;
$$;
create trigger shops_description_by before update of description_nl on public.shops
  for each row execute function public.shops_description_by();

grant select (description_by) on public.shops to anon, authenticated;

-- New column appended at the end, as `create or replace view` requires.
create or replace view public.shops_public with (security_invoker = true) as
  select
    id, slug, name, domain, category_id, platform, product_count_est, domain_first_seen,
    keurmerk, keurmerk_status, affiliate_available, price_level, has_physical_store,
    store_city, ships_from_country, score, score_version, score_label,
    description_nl, verified_badge_until, updated_at, status, indexable_since, data_changed_at, description_by
  from public.shops
  where status in ('published', 'disputed');

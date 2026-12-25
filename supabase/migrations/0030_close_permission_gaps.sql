-- 0030: close three permission gaps found in the 2026-12-25 audit (H1, H2, H3).
-- Additive: one generated column, replaced policies. No data changes.

-- H1. A shop that was only prenotified must not become public because someone disputes it.
-- 0008 made every `disputed` shop visible. From now on a disputed shop is visible only when it
-- was published before the dispute. A null status_before_dispute is a dispute from before 0009,
-- when only published shops could be disputed.
-- `listed` is a generated column so the public view and policy need no access to
-- status_before_dispute, which stays internal (0009).
alter table public.shops
  add column listed boolean generated always as (
    status = 'published'
    or (status = 'disputed' and coalesce(status_before_dispute, 'published') = 'published')
  ) stored;
grant select (listed) on public.shops to anon, authenticated;

drop policy shops_public_read_listed on public.shops;
create policy shops_public_read_listed on public.shops
  for select to anon, authenticated using (listed);

-- Same columns in the same order as 0029; only the filter changes. The filter must be in the
-- view too: server code reads this view with the service role, which skips RLS.
create or replace view public.shops_public with (security_invoker = true) as
  select
    id, slug, name, domain, category_id, platform, product_count_est, domain_first_seen,
    keurmerk, keurmerk_status, affiliate_available, price_level, has_physical_store,
    store_city, ships_from_country, score, score_version, score_label,
    description_nl, verified_badge_until, updated_at, status, indexable_since, data_changed_at, description_by
  from public.shops
  where listed;

-- H2. The Dispute Handler decides once, on an open dispute. It must not reopen its own reply or
-- take back a dispute that is waiting for a human (gate G4).
drop policy disputes_dispute_update on public.disputes;
create policy disputes_dispute_update on public.disputes for update to agent_dispute
  using (status = 'open')
  with check (status in ('agent_replied', 'awaiting_human'));

-- H3. The Ops Watchdog pauses for a limited time, and never the jobs that carry a legal duty
-- or that deliver and lift its own pauses.
--   * paused_until is at most 72 hours ahead (the tool uses 48).
--   * enabled.<agent> = false needs a running paused_until.<agent>, so every pause has an end
--     that scripts/ops/health.ts lifts. A switch-off without an end date stays a human action.
--   * Protected jobs: dispute removals, restores and replies (48-hour duty), the email sender,
--     health (lifts pauses), escalations, and the Watchdog itself.
create function public.ops_may_pause(setting_key text) returns boolean
  language sql immutable
  set search_path = ''
as $$
  select split_part(setting_key, '.', 2) <> ''
    and substr(setting_key, strpos(setting_key, '.') + 1) not in (
      'dispute-removals', 'dispute-restore', 'dispute-replies', 'email-sender',
      'health', 'escalations', 'ops-watchdog'
    );
$$;
revoke all on function public.ops_may_pause(text) from public;
grant execute on function public.ops_may_pause(text) to agent_ops;

drop policy agent_settings_ops_pause_insert on public.agent_settings;
drop policy agent_settings_ops_pause_update on public.agent_settings;

create policy agent_settings_ops_pause_insert on public.agent_settings for insert to agent_ops
  with check (
    public.ops_may_pause(key)
    and (
      (key like 'paused_until.%' and jsonb_typeof(value) = 'string'
        and (value #>> '{}')::timestamptz > now()
        and (value #>> '{}')::timestamptz <= now() + interval '72 hours')
      or (key like 'enabled.%' and value = 'false'::jsonb and exists (
        select 1 from public.agent_settings p
        where p.key = 'paused_until.' || substr(agent_settings.key, length('enabled.') + 1)
          and jsonb_typeof(p.value) = 'string' and (p.value #>> '{}')::timestamptz > now()
      ))
    )
  );
create policy agent_settings_ops_pause_update on public.agent_settings for update to agent_ops
  using ((key like 'enabled.%' or key like 'paused_until.%') and public.ops_may_pause(key))
  with check (
    public.ops_may_pause(key)
    and (
      (key like 'paused_until.%' and jsonb_typeof(value) = 'string'
        and (value #>> '{}')::timestamptz > now()
        and (value #>> '{}')::timestamptz <= now() + interval '72 hours')
      or (key like 'enabled.%' and value = 'false'::jsonb and exists (
        select 1 from public.agent_settings p
        where p.key = 'paused_until.' || substr(agent_settings.key, length('enabled.') + 1)
          and jsonb_typeof(p.value) = 'string' and (p.value #>> '{}')::timestamptz > now()
      ))
    )
  );

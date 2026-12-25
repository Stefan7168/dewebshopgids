-- 0031: the Score Auditor proposes a keurmerk check, a person confirms it (audit finding M5).
-- Until now the Auditor could set shops.keurmerk_status = 'verified' itself, from certificate
-- page text, which is untrusted data. A verified keurmerk is shown publicly as a checked fact and
-- lifts the score floor. From now on the Auditor writes a proposal; approval in /admin creates a
-- 'keurmerk' fact override, which the nightly apply-overrides step writes to the shop.
-- The Auditor keeps moving shops between draft and hidden (0006).

revoke update (keurmerk_status, keurmerk_verified_method) on public.shops from agent_auditor;

create table public.keurmerk_proposals (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  -- The keurmerk keys the shop claims, copied from shops.keurmerk when proposed.
  keurmerk text[] not null check (cardinality(keurmerk) between 1 and 4),
  -- The Auditor's own words on what the certificate page shows. Treat as untrusted.
  method text not null check (char_length(method) between 10 and 300),
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected')),
  agent_run_id uuid references public.agent_runs (id) on delete set null,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
-- One open proposal per shop.
create unique index keurmerk_proposals_one_open on public.keurmerk_proposals (shop_id) where status = 'proposed';

alter table public.keurmerk_proposals enable row level security;
revoke all on public.keurmerk_proposals from anon, authenticated;

grant select on public.keurmerk_proposals to agent_auditor;
grant insert (shop_id, keurmerk, method, agent_run_id) on public.keurmerk_proposals to agent_auditor;
create policy keurmerk_proposals_auditor_read on public.keurmerk_proposals for select to agent_auditor using (true);
-- Only for a shop that is not public yet and still unverified, and only the keurmerk the shop claims.
create policy keurmerk_proposals_auditor_insert on public.keurmerk_proposals for insert to agent_auditor
  with check (
    status = 'proposed' and decided_by is null and decided_at is null
    and exists (
      select 1 from public.shops s
      where s.id = shop_id and s.keurmerk_status = 'unverified' and s.status in ('draft', 'hidden')
        and s.keurmerk = keurmerk_proposals.keurmerk
    )
  );

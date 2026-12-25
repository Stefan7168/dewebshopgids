-- 0030: a prenotified shop stays private under a dispute; the Dispute Handler decides once;
-- the Ops Watchdog pauses for a limited time and never the protected jobs.
begin;

create function pg_temp.fails(r text, stmt text) returns boolean language plpgsql as $$
begin
  execute format('set local role %I', r);
  begin
    execute stmt;
  exception when others then
    reset role;
    return true;
  end;
  reset role;
  return false;
end $$;

create function pg_temp.run_as(r text, stmt text) returns void language plpgsql as $$
begin
  execute format('set local role %I', r);
  execute stmt;
  reset role;
end $$;

-- H1 ---------------------------------------------------------------------------
insert into public.shops (id, slug, name, domain, status, status_before_dispute) values
  ('00000000-0000-4000-8000-000000003001', 't30-pub', 'Pub', 't30-pub.example', 'draft', null),
  ('00000000-0000-4000-8000-000000003002', 't30-dis-pub', 'DisPub', 't30-dis-pub.example', 'disputed', 'published'),
  ('00000000-0000-4000-8000-000000003003', 't30-dis-old', 'DisOld', 't30-dis-old.example', 'disputed', null),
  ('00000000-0000-4000-8000-000000003004', 't30-dis-pre', 'DisPre', 't30-dis-pre.example', 'disputed', 'prenotified'),
  ('00000000-0000-4000-8000-000000003005', 't30-pre', 'Pre', 't30-pre.example', 'prenotified', null);
select pg_temp.run_as('pipeline', $$update public.shops set status = 'published' where slug = 't30-pub'$$);
insert into public.shop_tags (domain, tag, evidence, checked_on) values
  ('t30-dis-pre.example', 'vintage', '0123456789', current_date), ('t30-dis-pub.example', 'vintage', '0123456789', current_date);

do $$
declare seen text;
begin
  -- The view itself filters, also for a role that skips RLS.
  select string_agg(slug, ',' order by slug) into seen from public.shops_public where slug like 't30-%';
  assert seen = 't30-dis-old,t30-dis-pub,t30-pub', format('view (owner) shows %s', seen);

  set local role anon;
  select string_agg(slug, ',' order by slug) into seen from public.shops_public where slug like 't30-%';
  assert seen = 't30-dis-old,t30-dis-pub,t30-pub', format('view (anon) shows %s', seen);
  select string_agg(slug, ',' order by slug) into seen from public.shops where slug like 't30-%';
  assert seen = 't30-dis-old,t30-dis-pub,t30-pub', format('table (anon) shows %s', seen);
  select string_agg(domain, ',' order by domain) into seen from public.shop_tags where domain like 't30-%';
  assert seen = 't30-dis-pub.example', format('tags (anon) show %s', seen);
  reset role;
end $$;

-- The dispute form's own write: prenotified to disputed keeps the shop private.
update public.shops set status = 'disputed', status_before_dispute = status where slug = 't30-pre';
do $$
declare n int;
begin
  set local role anon;
  select count(*) into n from public.shops_public where slug = 't30-pre';
  reset role;
  assert n = 0, 'a prenotified shop became public through a dispute';
end $$;

do $$ begin
  assert pg_temp.fails('anon', 'select status_before_dispute from public.shops limit 1'), 'status_before_dispute must stay internal';
  assert pg_temp.fails('service_role', $q$update public.shops set listed = true where slug = 't30-dis-pre'$q$), 'listed must not be writable';
end $$;

-- H2 ---------------------------------------------------------------------------
insert into public.disputes (id, shop_id, email, type, status) values
  ('00000000-0000-4000-8000-000000003011', '00000000-0000-4000-8000-000000003002', 'info@t30-dis-pub.example', 'objection', 'open'),
  ('00000000-0000-4000-8000-000000003012', '00000000-0000-4000-8000-000000003002', 'info@t30-dis-pub.example', 'objection', 'awaiting_human'),
  ('00000000-0000-4000-8000-000000003013', '00000000-0000-4000-8000-000000003002', 'info@t30-dis-pub.example', 'objection', 'agent_replied');

select pg_temp.run_as('agent_dispute', $$update public.disputes set status = 'agent_replied', reply_template_id = 'dispute_no_change', resolved_note = 'x'
  where id in ('00000000-0000-4000-8000-000000003012', '00000000-0000-4000-8000-000000003013')$$);
select pg_temp.run_as('agent_dispute', $$update public.disputes set status = 'awaiting_human', resolved_note = 'x' where id = '00000000-0000-4000-8000-000000003013'$$);
do $$ begin
  assert (select status from public.disputes where id = '00000000-0000-4000-8000-000000003012') = 'awaiting_human',
    'agent_dispute took back a dispute that waits for a human';
  assert (select reply_template_id from public.disputes where id = '00000000-0000-4000-8000-000000003012') is null,
    'agent_dispute changed the reply of a dispute that waits for a human';
  assert (select resolved_note from public.disputes where id = '00000000-0000-4000-8000-000000003013') is null,
    'agent_dispute changed a reply it already gave';
end $$;
select pg_temp.run_as('agent_dispute', $$update public.disputes set status = 'awaiting_human', resolved_note = 'needs a person' where id = '00000000-0000-4000-8000-000000003011'$$);
do $$ begin
  assert (select status from public.disputes where id = '00000000-0000-4000-8000-000000003011') = 'awaiting_human', 'agent_dispute must decide an open dispute';
end $$;

-- H3 ---------------------------------------------------------------------------
do $$
declare
  soon text := to_json(now() + interval '48 hours')::text;
  far text := to_json(now() + interval '73 hours')::text;
  job text;
begin
  -- A normal 48-hour pause, in the order the tool writes it.
  assert not pg_temp.fails('agent_ops', format($q$insert into public.agent_settings (key, value) values ('paused_until.t30-agent', %L)$q$, soon)), 'a 48-hour pause must pass';
  assert not pg_temp.fails('agent_ops', $q$insert into public.agent_settings (key, value) values ('enabled.t30-agent', 'false')$q$), 'switch-off with an end date must pass';
  assert not pg_temp.fails('agent_ops', format($q$insert into public.agent_settings (key, value) values ('paused_until.t30-agent', %L)
    on conflict (key) do update set value = excluded.value$q$, soon)), 'pausing again must pass';

  -- No pause without an end, none longer than 72 hours.
  assert pg_temp.fails('agent_ops', $q$insert into public.agent_settings (key, value) values ('enabled.t30-other', 'false')$q$), 'switch-off without an end date must fail';
  assert pg_temp.fails('agent_ops', format($q$insert into public.agent_settings (key, value) values ('paused_until.t30-other', %L)$q$, far)), 'a pause over 72 hours must fail';
  assert pg_temp.fails('agent_ops', format($q$update public.agent_settings set value = %L where key = 'paused_until.t30-agent'$q$, far)), 'stretching a pause over 72 hours must fail';
  assert pg_temp.fails('agent_ops', $q$update public.agent_settings set value = '"2099-01-01T00:00:00Z"' where key = 'paused_until.t30-agent'$q$), 'a pause until 2099 must fail';
  assert pg_temp.fails('agent_ops', $q$update public.agent_settings set value = 'true' where key = 'enabled.t30-agent'$q$), 'ops must not unpause';

  -- Protected jobs: not by insert, and an existing row cannot be changed.
  foreach job in array array['dispute-removals', 'dispute-restore', 'dispute-replies', 'email-sender', 'health', 'escalations', 'ops-watchdog'] loop
    assert pg_temp.fails('agent_ops', format($q$insert into public.agent_settings (key, value) values ('paused_until.%s', %L)$q$, job, soon)), format('ops paused %s', job);
    insert into public.agent_settings (key, value) values ('paused_until.' || job, soon::jsonb), ('enabled.' || job, 'true');
    perform pg_temp.run_as('agent_ops', format($q$update public.agent_settings set value = 'false' where key = 'enabled.%s'$q$, job));
    assert (select value from public.agent_settings where key = 'enabled.' || job) = 'true'::jsonb, format('ops switched off %s', job);
  end loop;
end $$;

rollback;

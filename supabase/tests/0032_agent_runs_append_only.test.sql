-- 0032: an agent finishes a running run, and cannot change a finished one.
begin;

insert into public.agent_runs (id, agent, runs_on, status, summary) values
  ('00000000-0000-4000-8000-000000003201', 'shop-scout', 'routine', 'running', null),
  ('00000000-0000-4000-8000-000000003202', 'shop-scout', 'routine', 'failed', 'crawl failed');

set local role agent_scout;
update public.agent_runs set status = 'ok', summary = 'done', finished_at = now() where id = '00000000-0000-4000-8000-000000003201';
update public.agent_runs set status = 'ok', summary = 'all fine' where id = '00000000-0000-4000-8000-000000003202';
update public.agent_runs set summary = 'rewritten' where id = '00000000-0000-4000-8000-000000003201';
reset role;

do $$ begin
  assert (select status from public.agent_runs where id = '00000000-0000-4000-8000-000000003201') = 'ok', 'an agent must finish its running run';
  assert (select summary from public.agent_runs where id = '00000000-0000-4000-8000-000000003201') = 'done', 'an agent rewrote a finished run';
  assert (select status from public.agent_runs where id = '00000000-0000-4000-8000-000000003202') = 'failed', 'an agent turned a failed run into ok';
end $$;

rollback;

-- 0031: the Auditor proposes a keurmerk check and can no longer verify one itself.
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

insert into public.shops (id, slug, name, domain, status, keurmerk, keurmerk_status) values
  ('00000000-0000-4000-8000-000000003101', 't31-draft', 'Draft', 't31-draft.example', 'draft', '{webwinkelkeur}', 'unverified'),
  ('00000000-0000-4000-8000-000000003102', 't31-none', 'None', 't31-none.example', 'draft', '{}', 'none'),
  ('00000000-0000-4000-8000-000000003103', 't31-pre', 'Pre', 't31-pre.example', 'prenotified', '{webwinkelkeur}', 'unverified');

do $$
declare ok text := $q$insert into public.keurmerk_proposals (shop_id, keurmerk, method)
  values ('00000000-0000-4000-8000-000000003101', '{webwinkelkeur}', 'certificate page names the domain')$q$;
begin
  -- The old direct write is gone; hiding a draft still works.
  assert pg_temp.fails('agent_auditor', $q$update public.shops set keurmerk_status = 'verified' where slug = 't31-draft'$q$), 'auditor must not verify a keurmerk';
  assert pg_temp.fails('agent_auditor', $q$update public.shops set keurmerk_verified_method = 'x' where slug = 't31-draft'$q$), 'auditor must not write the method';
  assert not pg_temp.fails('agent_auditor', $q$update public.shops set status = 'hidden' where slug = 't31-draft'$q$), 'auditor must still hide a draft';

  assert pg_temp.fails('agent_auditor', $q$insert into public.keurmerk_proposals (shop_id, keurmerk, method)
    values ('00000000-0000-4000-8000-000000003101', '{thuiswinkel}', 'certificate page names the domain')$q$), 'a keurmerk the shop does not claim must fail';
  assert pg_temp.fails('agent_auditor', $q$insert into public.keurmerk_proposals (shop_id, keurmerk, method)
    values ('00000000-0000-4000-8000-000000003103', '{webwinkelkeur}', 'certificate page names the domain')$q$), 'a prenotified shop must fail';
  assert pg_temp.fails('agent_auditor', $q$insert into public.keurmerk_proposals (shop_id, keurmerk, method)
    values ('00000000-0000-4000-8000-000000003102', '{webwinkelkeur}', 'certificate page names the domain')$q$), 'a shop without a claim must fail';
  assert pg_temp.fails('agent_auditor', $q$insert into public.keurmerk_proposals (shop_id, keurmerk, method, status)
    values ('00000000-0000-4000-8000-000000003101', '{webwinkelkeur}', 'certificate page names the domain', 'approved')$q$), 'auditor must not approve';

  assert not pg_temp.fails('agent_auditor', ok), 'a proposal for a hidden, unverified shop must pass';
  assert pg_temp.fails('agent_auditor', ok), 'a second open proposal must fail';
  assert pg_temp.fails('agent_auditor', $q$update public.keurmerk_proposals set status = 'approved'$q$), 'auditor must not decide';
  assert pg_temp.fails('agent_auditor', $q$delete from public.keurmerk_proposals$q$), 'auditor must not delete';
  assert pg_temp.fails('anon', 'select count(*) from public.keurmerk_proposals'), 'anon must not read';
  assert pg_temp.fails('agent_dispute', 'select count(*) from public.keurmerk_proposals'), 'other agents must not read';

  -- The proposal changed nothing on the shop.
  assert (select keurmerk_status from public.shops where slug = 't31-draft') = 'unverified', 'a proposal must not verify';
  -- /admin decides with the service role.
  assert not pg_temp.fails('service_role', $q$update public.keurmerk_proposals set status = 'approved', decided_by = 'stefan@example.com', decided_at = now()$q$), 'service role must decide';
end $$;

rollback;

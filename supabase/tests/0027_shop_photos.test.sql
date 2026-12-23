-- 0027: anon sees approved photos of listed shops only, never uploads; both owner confirmations are required;
-- purging a removed shop drops its photo rows and asks a person to delete the files.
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

insert into public.shops (id, slug, name, domain, status) values
  ('00000000-0000-4000-8000-000000002701', 'ph-1', 'PH1', 'ph1.example', 'draft'),
  ('00000000-0000-4000-8000-000000002702', 'ph-2', 'PH2', 'ph2.example', 'removed');
insert into public.shop_claims (id, shop_id, token_hash, expires_at) values
  ('00000000-0000-4000-8000-000000002711', '00000000-0000-4000-8000-000000002701', 'h1', now() + interval '7 days'),
  ('00000000-0000-4000-8000-000000002712', '00000000-0000-4000-8000-000000002702', 'h2', now() + interval '7 days');
insert into public.shop_photos (shop_id, path, width, height, approved_by) values
  ('00000000-0000-4000-8000-000000002701', '00000000-0000-4000-8000-000000002701/00000000-0000-4000-8000-0000000027a1.webp', 1600, 1067, 'admin@example.com'),
  ('00000000-0000-4000-8000-000000002702', '00000000-0000-4000-8000-000000002702/00000000-0000-4000-8000-0000000027a2.webp', 1600, 1067, 'admin@example.com');
insert into public.shop_photo_edits (shop_id, claim_id, path, width, height, rights_confirmed, no_people_confirmed) values
  ('00000000-0000-4000-8000-000000002702', '00000000-0000-4000-8000-000000002712',
   '00000000-0000-4000-8000-000000002702/00000000-0000-4000-8000-0000000027b2.webp', 1600, 1067, true, true);

do $$
declare n int;
begin
  set local role anon;
  select count(*) into n from public.shop_photos;
  reset role;
  assert n = 0, 'anon sees no photos of unlisted shops';
  assert pg_temp.fails('anon', 'select approved_by from public.shop_photos'), 'anon must not read who approved';
  assert pg_temp.fails('anon', 'select id from public.shop_photo_edits'), 'anon must not read uploads';
  assert pg_temp.fails('anon', 'insert into public.shop_photos (shop_id, path, width, height, approved_by) values (''00000000-0000-4000-8000-000000002701'', ''x'', 1, 1, ''x'')'), 'anon must not write photos';
  assert pg_temp.fails('pipeline', 'delete from public.shop_photos'), 'pipeline must not touch photos';
  assert pg_temp.fails('agent_scout', 'select path from public.shop_photos'), 'agents do not read photos';
  assert pg_temp.fails('postgres', 'insert into public.shop_photo_edits (shop_id, claim_id, path, width, height, rights_confirmed, no_people_confirmed) values (''00000000-0000-4000-8000-000000002701'', ''00000000-0000-4000-8000-000000002711'', ''00000000-0000-4000-8000-000000002701/00000000-0000-4000-8000-0000000027c1.webp'', 10, 10, true, false)'), 'no-people box is required';
  assert pg_temp.fails('postgres', 'insert into public.shop_photo_edits (shop_id, claim_id, path, width, height, rights_confirmed, no_people_confirmed) values (''00000000-0000-4000-8000-000000002701'', ''00000000-0000-4000-8000-000000002711'', ''../../etc/passwd.webp'', 10, 10, true, true)'), 'path shape is enforced';
  assert pg_temp.fails('postgres', 'insert into public.shop_photo_edits (shop_id, claim_id, path, width, height, rights_confirmed, no_people_confirmed) values (''00000000-0000-4000-8000-000000002702'', ''00000000-0000-4000-8000-000000002712'', ''00000000-0000-4000-8000-000000002702/00000000-0000-4000-8000-0000000027d2.webp'', 10, 10, true, true)'), 'one open upload per shop';
end $$;

alter table public.shops disable trigger shops_guard_publish;
update public.shops set status = 'published' where id = '00000000-0000-4000-8000-000000002701';
alter table public.shops enable trigger shops_guard_publish;

do $$
declare n int;
begin
  set local role anon;
  select count(*) into n from public.shop_photos;
  reset role;
  assert n = 1, 'anon sees the photo of a listed shop only';
end $$;

-- Purge (0026 sets purged_at): photo rows go, one escalation asks to delete the files.
update public.shops set purged_at = now() where id = '00000000-0000-4000-8000-000000002702';
do $$
begin
  assert not exists (select 1 from public.shop_photos where shop_id = '00000000-0000-4000-8000-000000002702'), 'photo row purged';
  assert not exists (select 1 from public.shop_photo_edits where shop_id = '00000000-0000-4000-8000-000000002702'), 'upload row purged';
  assert (select count(*) from public.agent_escalations where kind = 'removed_shop_photos' and title like '%ph2.example') = 1, 'one escalation for the files';
  assert exists (select 1 from public.shop_photos where shop_id = '00000000-0000-4000-8000-000000002701'), 'other shops keep their photo';
end $$;

rollback;

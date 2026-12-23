-- 0028: the stage starts at 0 and anon reads only the stage; AI text moved to drafts; the index
-- mark clears when a shop leaves the site; data_changed_at ignores crawl-only updates.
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

do $$
declare n int; v smallint;
begin
  assert (select stage from public.index_settings) = 0, 'stage starts at 0';
  assert pg_temp.fails('postgres', 'insert into public.index_settings (id, stage) values (false, 1)'), 'one row only';
  assert pg_temp.fails('postgres', 'update public.index_settings set stage = 5'), 'stage 0 to 4';
  set local role anon;
  select stage into v from public.index_settings;
  reset role;
  assert v = 0, 'anon reads the stage';
  assert pg_temp.fails('anon', 'select weekly_cap from public.index_settings'), 'anon reads the stage only';
  assert pg_temp.fails('anon', 'update public.index_settings set stage = 4'), 'anon cannot change the stage';
  assert pg_temp.fails('agent_guide', 'update public.index_settings set stage = 4'), 'agents cannot change the stage';
  assert pg_temp.fails('pipeline', 'update public.index_settings set stage = 4'), 'the pipeline only reads the stage';
  assert pg_temp.fails('anon', 'select description_draft_nl from public.shops'), 'drafts are internal';
end $$;

insert into public.shops (id, slug, name, domain, status, score, description_draft_nl) values
  ('00000000-0000-4000-8000-000000002801', 'ix-1', 'IX1', 'ix1.example', 'draft', 70, 'Een concept.');

alter table public.shops disable trigger shops_guard_publish;
update public.shops set status = 'published' where id = '00000000-0000-4000-8000-000000002801';
alter table public.shops enable trigger shops_guard_publish;
update public.shops set indexable_since = now(), data_changed_at = '2026-01-01' where id = '00000000-0000-4000-8000-000000002801';

do $$
declare r record;
begin
  -- A crawl-only change (updated_at, product method) keeps data_changed_at.
  update public.shops set product_count_method = 'sitemap' where id = '00000000-0000-4000-8000-000000002801';
  select * into r from public.shops where id = '00000000-0000-4000-8000-000000002801';
  assert r.data_changed_at = '2026-01-01'::timestamptz, 'no shown fact changed';
  update public.shops set score = 71 where id = '00000000-0000-4000-8000-000000002801';
  select * into r from public.shops where id = '00000000-0000-4000-8000-000000002801';
  assert r.data_changed_at > '2026-01-01'::timestamptz, 'a score change moves data_changed_at';
  assert r.indexable_since is not null, 'still indexable while published';

  set local role anon;
  select indexable_since, data_changed_at into r from public.shops_public where slug = 'ix-1';
  reset role;
  assert r.indexable_since is not null, 'anon reads the index mark through the view';

  update public.shops set status = 'disputed' where id = '00000000-0000-4000-8000-000000002801';
  assert (select indexable_since from public.shops where id = '00000000-0000-4000-8000-000000002801') is null, 'leaving published clears the mark';
end $$;

do $$
begin
  assert pg_temp.fails('anon', 'select index_approved_by from public.guide_issues'), 'who approved stays internal';
  assert pg_temp.fails('agent_guide', 'update public.guide_issues set index_approved_at = now()'), 'the Guide Editor cannot approve for Google';
end $$;

rollback;

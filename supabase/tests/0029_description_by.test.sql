-- 0029: description_by is public, set with the text, and reset when the text changes without it.
begin;

insert into public.shops (id, slug, name, domain, status) values
  ('00000000-0000-4000-8000-000000002901', 'db-1', 'DB1', 'db1.example', 'draft');
alter table public.shops disable trigger shops_guard_publish;
update public.shops set status = 'published' where id = '00000000-0000-4000-8000-000000002901';
alter table public.shops enable trigger shops_guard_publish;

do $$
declare b text;
begin
  update public.shops set description_nl = 'Een samenvatting van de eigen site.', description_by = 'ai' where slug = 'db-1';
  set local role anon;
  select description_by into b from public.shops_public where slug = 'db-1';
  reset role;
  assert b = 'ai', 'anon reads who wrote it';
  -- The nightly override step writes the same text again: nothing changes.
  update public.shops set description_nl = 'Een samenvatting van de eigen site.' where slug = 'db-1';
  assert (select description_by from public.shops where slug = 'db-1') = 'ai', 'same text keeps the label';
  update public.shops set description_nl = 'Een correctie na een herbeoordeling.' where slug = 'db-1';
  assert (select description_by from public.shops where slug = 'db-1') is null, 'other text without a label resets it';
  update public.shops set description_nl = 'Tekst van de webshop zelf.', description_by = 'owner' where slug = 'db-1';
  assert (select description_by from public.shops where slug = 'db-1') = 'owner', 'set together with the text';
end $$;

rollback;

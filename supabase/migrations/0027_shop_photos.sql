-- 0027: one photo per shop, uploaded by the owner (Stefan 2026-12-23: "we will use shop photos").
-- The owner proves control of the shop with the claim link (0015), uploads a photo and confirms that they
-- own the rights and that no people are on it (no face data). A person approves it in /admin/fotos.
-- Files live in Supabase Storage: pending uploads in a private bucket, approved photos in a public one.
-- Server code re-encodes every file (metadata such as GPS location is dropped) and uses the service role.
-- Until this runs, pages show the empty placeholder and the upload form says photos are not open yet.

-- The approved photo. Public read only for listed shops, path only.
create table public.shop_photos (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  path text not null check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'),
  width int not null check (width between 1 and 4000),
  height int not null check (height between 1 and 4000),
  approved_by text not null,
  approved_at timestamptz not null default now()
);

-- Owner uploads waiting for a person. One open upload per shop: a new one replaces the old in code.
create table public.shop_photo_edits (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  claim_id uuid not null references public.shop_claims (id) on delete cascade,
  path text not null check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'),
  width int not null check (width between 1 and 4000),
  height int not null check (height between 1 and 4000),
  -- Both boxes must be ticked; stored so a later dispute can see what the owner confirmed.
  rights_confirmed boolean not null check (rights_confirmed),
  no_people_confirmed boolean not null check (no_people_confirmed),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text check (char_length(review_note) <= 500),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index shop_photo_edits_one_pending on public.shop_photo_edits (shop_id) where status = 'pending';

alter table public.shop_photos enable row level security;
alter table public.shop_photo_edits enable row level security;
revoke all on public.shop_photos, public.shop_photo_edits from anon, authenticated;

grant select (shop_id, path, width, height) on public.shop_photos to anon, authenticated;
create policy shop_photos_public_read on public.shop_photos for select to anon, authenticated
  using (exists (select 1 from public.shops s where s.id = shop_photos.shop_id and s.status in ('published', 'disputed')));

-- A removed shop's photo goes with the rest of its data (0026). Storage files cannot be deleted from SQL,
-- so a needs-human escalation asks a person to delete them in the Storage dashboard.
create function public.purge_shop_photos() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.shop_photos where shop_id = new.id)
     or exists (select 1 from public.shop_photo_edits where shop_id = new.id) then
    insert into public.agent_escalations (agent, kind, title, body_md, label)
    values ('dispute-removals', 'removed_shop_photos', 'Delete photo files of removed shop: ' || new.domain,
            'Shop `' || new.domain || '` was removed at the owner''s request. In Supabase Storage, delete the folder `'
            || new.id || '/` in the buckets `shop-photos` and `shop-photo-uploads`.',
            'needs-human');
  end if;
  delete from public.shop_photos where shop_id = new.id;
  delete from public.shop_photo_edits where shop_id = new.id;
  return new;
end $$;
revoke all on function public.purge_shop_photos() from public, anon, authenticated;

create trigger shops_purge_photos after update of purged_at on public.shops
  for each row when (old.purged_at is null and new.purged_at is not null)
  execute function public.purge_shop_photos();

-- Buckets (Supabase only; the local test database has no storage schema). Free plan: 1 GB in total,
-- so files are capped at 2 MB; a re-encoded photo is about 200 KB.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('shop-photo-uploads', 'shop-photo-uploads', false, 2097152, array['image/webp']),
           ('shop-photos', 'shop-photos', true, 2097152, array['image/webp'])
    on conflict (id) do nothing;
  end if;
end $$;

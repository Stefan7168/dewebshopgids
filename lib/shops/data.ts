"use cache";
// Public reads for the shop, category and home pages. Anon key without cookies, so
// RLS limits every read to `shops_public` and `categories`, and results can be cached.
// /api/revalidate expires the "shops" tag after the publish job; hourly as a fallback.
import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import type { FeaturedPlacement } from "../featured/select";
import type { Category, PublicShop } from "./present";

const SHOP_COLS =
  "id, slug, name, domain, category_id, platform, product_count_est, domain_first_seen, keurmerk, keurmerk_status, affiliate_available, price_level, has_physical_store, store_city, ships_from_country, score, score_version, score_label, description_nl, verified_badge_until, updated_at, status";
/** Newer columns first: 0029 (description_by), then 0028 (index gate). Until 0028 runs no shop is indexable. */
const COL_SETS = [`${SHOP_COLS}, indexable_since, data_changed_at, description_by`, `${SHOP_COLS}, indexable_since, data_changed_at`, SHOP_COLS];
const missingColumn = (e: { code?: string }) => e.code === "42703" || e.code === "PGRST204";

/** One select on shops_public, with the newest columns that exist. */
async function selectShops<T>(run: (cols: string) => PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }>) {
  let res = await run(COL_SETS[0]);
  for (const cols of COL_SETS.slice(1)) {
    if (!res.error || !missingColumn(res.error)) break;
    res = await run(cols);
  }
  return res;
}

function anon() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null; // CI builds without Supabase env: render empty pages
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function getCategories(): Promise<Category[]> {
  cacheTag("shops");
  cacheLife("hours");
  const db = anon();
  if (!db) return [];
  const { data, error } = await db.from("categories").select("id, slug, name_nl, parent_id, intro_nl, seo_title, sort_order").order("sort_order");
  if (error) throw new Error(`categories: ${error.message}`);
  return data as Category[];
}

/** Supabase returns at most 1000 rows per request (PostgREST max_rows), so larger reads page. */
const PAGE = 1000;

/** All published shops. At launch size (150) one read is cheaper than per-page queries. */
export async function getPublishedShops(): Promise<PublicShop[]> {
  cacheTag("shops");
  cacheLife("hours");
  const db = anon();
  if (!db) return [];
  const all: PublicShop[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await selectShops((cols) => db.from("shops_public").select(cols).order("id").range(from, from + PAGE - 1));
    if (error) throw new Error(`shops_public: ${error.message}`);
    const rows = (data ?? []) as unknown as PublicShop[];
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  const [tags, photos] = await Promise.all([getShopTags(db), getShopPhotos(db)]);
  if (!tags.size && !photos.size) return all;
  return all.map((s) => ({
    ...s,
    ...(tags.has(s.domain) ? { tags: tags.get(s.domain) } : {}),
    ...(photos.has(s.id) ? { photo_path: photos.get(s.id) } : {}),
  }));
}

/** Approved owner photos per shop id (migration 0027). RLS returns only listed shops. Missing table: none. */
async function getShopPhotos(db: NonNullable<ReturnType<typeof anon>>, shopId?: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  let q = db.from("shop_photos").select("shop_id, path").limit(5000);
  if (shopId) q = q.eq("shop_id", shopId);
  const { data, error } = await q;
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return out;
    throw new Error(`shop_photos: ${error.message}`);
  }
  for (const r of data as { shop_id: string; path: string }[]) out.set(r.shop_id, r.path);
  return out;
}

/** Hand-checked tags per domain (migration 0025). RLS returns only listed shops. Missing table: none. */
async function getShopTags(db: NonNullable<ReturnType<typeof anon>>): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const { data, error } = await db.from("shop_tags").select("domain, tag").limit(5000);
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return out;
    throw new Error(`shop_tags: ${error.message}`);
  }
  for (const r of data as { domain: string; tag: string }[]) out.set(r.domain, [...(out.get(r.domain) ?? []), r.tag]);
  return out;
}

export async function getShop(slug: string): Promise<PublicShop | null> {
  cacheTag("shops");
  cacheLife("hours");
  const db = anon();
  if (!db) return null;
  const { data, error } = await selectShops((cols) => db.from("shops_public").select(cols).eq("slug", slug).maybeSingle());
  if (error) throw new Error(`shops_public: ${error.message}`);
  if (!data) return null;
  const shop = data as unknown as PublicShop;
  const photo = (await getShopPhotos(db, shop.id)).get(shop.id);
  return photo ? { ...shop, photo_path: photo } : shop;
}

/** Live "Uitgelicht" placements. Empty until migration 0014 runs, so pages never fail on it. */
export async function getFeaturedPlacements(): Promise<FeaturedPlacement[]> {
  cacheTag("shops");
  cacheLife("hours");
  const db = anon();
  if (!db) return [];
  const { data, error } = await db.from("featured_public").select("shop_id, active_until");
  if (error) return [];
  return data as FeaturedPlacement[];
}

/** Nightly popularity ranks (migration 0019). Empty if the table is missing, so pages never fail on it. */
export async function getPopularity(): Promise<{ shop_id: string; rank: number }[]> {
  cacheTag("shops");
  cacheLife("hours");
  const db = anon();
  if (!db) return [];
  const { data, error } = await db.from("shop_popularity").select("shop_id, rank").order("rank");
  if (error) return [];
  return data as { shop_id: string; rank: number }[];
}

/** Today's date (YYYY-MM-DD), cached so prerendered pages can compare dates; badge grace covers the lag. */
export async function cachedToday(): Promise<string> {
  cacheLife("hours");
  return new Date().toISOString().slice(0, 10);
}

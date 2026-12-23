"use cache";
// The current index stage (migration 0028). Anon read of one column; anything missing or failing
// means stage 0, so a page is never indexable by accident. Cached under "shops" like the page data.
import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { toStage, type IndexStage } from "./index-gate";

export async function getIndexStage(): Promise<IndexStage> {
  cacheTag("shops");
  cacheLife("hours");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return 0;
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.from("index_settings").select("stage").maybeSingle();
  if (error || !data) return 0;
  return toStage(data.stage);
}

"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/require-admin";
import { toStage } from "@/lib/seo/index-gate";
import { createServiceClient } from "@/lib/supabase/service";

// Indexing plan: Stefan moves the stage or holds the weekly cap without a deploy. The stage must be
// typed in full, so a stray tap cannot open the site to Google.
export async function setIndexSettings(formData: FormData) {
  const email = await requireAdmin();
  const raw = String(formData.get("stage") ?? "");
  const stage = toStage(raw);
  if (String(stage) !== raw.trim()) throw new Error("stage must be 0, 1, 2, 3 or 4");
  if (String(formData.get("confirm") ?? "").trim().toUpperCase() !== `FASE ${stage}`) throw new Error(`type FASE ${stage} to confirm`);
  const capRaw = String(formData.get("weekly_cap") ?? "").trim();
  const weekly_cap = capRaw === "" ? null : Number(capRaw);
  if (weekly_cap !== null && !(Number.isInteger(weekly_cap) && weekly_cap >= 0)) throw new Error("weekly cap must be empty or a whole number from 0");
  const { error } = await createServiceClient().from("index_settings").update({ stage, weekly_cap, updated_by: email }).eq("id", true);
  if (error) throw new Error(error.message);
  updateTag("shops");
  revalidatePath("/admin/google");
}

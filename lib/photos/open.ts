import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

/** True once migration 0027 is in, so owner pages only mention photos when uploading works. */
export async function photosOpen(): Promise<boolean> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return false;
  const { error } = await createServiceClient().from("shop_photo_edits").select("id", { count: "exact", head: true }).limit(1);
  return !error;
}

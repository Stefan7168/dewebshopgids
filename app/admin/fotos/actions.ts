"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/require-admin";
import { PUBLIC_BUCKET, UPLOAD_BUCKET } from "@/lib/photos/core";
import { createServiceClient } from "@/lib/supabase/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Photo moderation: a person decides on every owner photo. Approval copies the file from the private
// upload bucket to the public one and replaces the shop's photo; the upload itself is then deleted.
export async function decidePhoto(formData: FormData) {
  const email = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const decision = formData.get("decision");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500) || null;
  if (!UUID.test(id)) throw new Error("invalid upload");
  if (decision !== "approved" && decision !== "rejected") throw new Error("invalid decision");

  const db = createServiceClient();
  const { data: e, error } = await db.from("shop_photo_edits").select("id, shop_id, path, width, height, status").eq("id", id).single();
  if (error) throw new Error(error.message);
  if (e.status !== "pending") throw new Error("upload is already decided");
  const now = new Date().toISOString();

  if (decision === "approved") {
    const { data: file, error: e1 } = await db.storage.from(UPLOAD_BUCKET).download(e.path);
    if (e1 || !file) throw new Error(e1?.message ?? "upload not found");
    const { error: e2 } = await db.storage.from(PUBLIC_BUCKET).upload(e.path, file, { contentType: "image/webp", upsert: true });
    if (e2) throw new Error(e2.message);
    const { data: old } = await db.from("shop_photos").select("path").eq("shop_id", e.shop_id).maybeSingle();
    const { error: e3 } = await db.from("shop_photos").upsert(
      { shop_id: e.shop_id, path: e.path, width: e.width, height: e.height, approved_by: email, approved_at: now },
      { onConflict: "shop_id" },
    );
    if (e3) throw new Error(e3.message);
    if (old && old.path !== e.path) await db.storage.from(PUBLIC_BUCKET).remove([old.path]);
  }

  const { error: e4 } = await db.from("shop_photo_edits")
    .update({ status: decision, review_note: note, reviewed_by: email, reviewed_at: now })
    .eq("id", id).eq("status", "pending");
  if (e4) throw new Error(e4.message);
  await db.storage.from(UPLOAD_BUCKET).remove([e.path]);
  if (decision === "approved") updateTag("shops");
  revalidatePath("/admin/fotos");
}

/** Take an approved photo offline again (an owner asks, or a problem shows up later). */
export async function removePhoto(formData: FormData) {
  await requireAdmin();
  const shopId = String(formData.get("shop_id") ?? "");
  if (!UUID.test(shopId)) throw new Error("invalid shop");
  const db = createServiceClient();
  const { data: p, error: readError } = await db.from("shop_photos").select("path").eq("shop_id", shopId).maybeSingle();
  if (readError) throw new Error(readError.message); // not "nothing to remove": the photo may still be live
  if (!p) return;
  const { error } = await db.from("shop_photos").delete().eq("shop_id", shopId);
  if (error) throw new Error(error.message);
  await db.storage.from(PUBLIC_BUCKET).remove([p.path]);
  updateTag("shops");
  revalidatePath("/admin/fotos");
}

"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/require-admin";
import { createServiceClient } from "@/lib/supabase/service";
import { LABEL_BELOW } from "@/lib/scoring/weights";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// DECISIONS.md 2026-12-25: a shop under 30 without a marketplace pattern is held until a person
// decides. "score" stores an approved score correction; the nightly apply-overrides step writes it
// (only the pipeline writes scores) and the publish job then treats the shop like any other.
// "hide" takes a shop that is not public yet out of the queue.
export async function decideHeldShop(formData: FormData) {
  const email = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const decision = formData.get("decision");
  if (!UUID.test(id)) throw new Error("invalid shop");
  if (decision !== "score" && decision !== "hide") throw new Error("invalid decision");

  const db = createServiceClient();
  const { data: shop, error } = await db.from("shops").select("id, score, score_label, status").eq("id", id).single();
  if (error) throw new Error(error.message);
  if (shop.score_label !== "audit_required" || shop.score == null || shop.score >= LABEL_BELOW) throw new Error("this shop is not held any more");

  if (decision === "hide") {
    const { data, error: e1 } = await db.from("shops").update({ status: "hidden" }).eq("id", id).in("status", ["draft", "prenotified"]).select("id");
    if (e1) throw new Error(e1.message);
    if (!data?.length) throw new Error("only a shop that is not public yet can be hidden here");
  } else {
    const raw = String(formData.get("score") ?? "").trim();
    const reason = String(formData.get("reason") ?? "").trim().slice(0, 2000);
    if (!/^\d{1,3}$/.test(raw) || Number(raw) < 1 || Number(raw) > 100) throw new Error("score: give a whole number from 1 to 100");
    if (reason.length < 10) throw new Error("reason: say in a sentence what you checked");
    const { error: e2 } = await db.from("score_overrides").update({ status: "revoked" }).eq("shop_id", id).in("status", ["approved", "applied"]);
    if (e2) throw new Error(e2.message);
    const { error: e3 } = await db.from("score_overrides").insert({
      shop_id: id, proposed_by: "human", old_total: shop.score, new_total: Number(raw),
      reason: `held under ${LABEL_BELOW}: ${reason}`, status: "approved", approved_by: email,
    });
    if (e3) throw new Error(e3.message);
  }
  revalidatePath("/admin/lage-scores");
}

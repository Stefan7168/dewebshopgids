"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/require-admin";
import { createServiceClient } from "@/lib/supabase/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Migration 0031: the Score Auditor only proposes a keurmerk check. Approval writes a 'keurmerk'
// fact override; the nightly apply-overrides step then marks the shop's keurmerk as verified.
export async function decideKeurmerk(formData: FormData) {
  const email = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const decision = formData.get("decision");
  if (!UUID.test(id)) throw new Error("invalid proposal");
  if (decision !== "approved" && decision !== "rejected") throw new Error("invalid decision");

  const db = createServiceClient();
  const { data: p, error } = await db.from("keurmerk_proposals").select("id, shop_id, keurmerk, status").eq("id", id).single();
  if (error) throw new Error(error.message);
  if (p.status !== "proposed") throw new Error("proposal is already decided");

  if (decision === "approved") {
    const { data: shop, error: e0 } = await db.from("shops").select("keurmerk, keurmerk_status").eq("id", p.shop_id).single();
    if (e0) throw new Error(e0.message);
    // The shop's claim may have changed since the proposal: approve only what is still claimed.
    if (shop.keurmerk_status !== "unverified" || JSON.stringify(shop.keurmerk) !== JSON.stringify(p.keurmerk)) {
      throw new Error("cannot approve: the shop's keurmerk changed since this proposal. Reject it; the Auditor proposes again.");
    }
    const { error: e1 } = await db.from("fact_overrides").update({ status: "revoked" })
      .eq("shop_id", p.shop_id).eq("fact", "keurmerk").in("status", ["approved", "applied"]);
    if (e1) throw new Error(e1.message);
    const { error: e2 } = await db.from("fact_overrides").insert({
      shop_id: p.shop_id, fact: "keurmerk", value: { keurmerk: p.keurmerk },
      reason: `Keurmerk gecontroleerd na voorstel van de Score Auditor (voorstel ${id})`, approved_by: email,
    });
    if (e2) throw new Error(e2.message);
  }

  const { data: done, error: e3 } = await db.from("keurmerk_proposals")
    .update({ status: decision, decided_by: email, decided_at: new Date().toISOString() })
    .eq("id", id).eq("status", "proposed").select("id");
  if (e3) throw new Error(e3.message);
  if (!done?.length) throw new Error("proposal is already decided");
  revalidatePath("/admin/keurmerken");
}

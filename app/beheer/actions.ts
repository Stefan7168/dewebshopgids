"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { checkoutBlock } from "@/lib/badge/eligibility";
import { checkoutConfig } from "@/lib/badge/pricing";
import { confirmationRecipient } from "@/lib/disputes/core";
import {
  CLAIMABLE_STATUSES,
  CLAIM_PER_SENDER_PER_HOUR,
  CLAIM_PER_SHOP_PER_DAY,
  CLAIM_SITE_WIDE_PER_HOUR,
  CLAIM_VALID_DAYS,
  claimEmail,
  descriptionProblem,
  normaliseDescription,
} from "@/lib/claims/core";
import { hashToken, isTokenShape, newToken, normaliseEmail } from "@/lib/newsletter/core";
import { sendEmail } from "@/lib/newsletter/resend";
import { UPLOAD_BUCKET, photoPath, uploadProblem } from "@/lib/photos/core";
import { processPhoto } from "@/lib/photos/process";
import { MemoryLimiter, senderKey } from "@/lib/rate-limit";
import { SITE } from "@/lib/site";
import { createBadgeCheckout } from "@/lib/stripe/checkout";
import { createPortalSession } from "@/lib/stripe/portal";
import { createServiceClient } from "@/lib/supabase/service";

export type FormState = { ok: boolean; message: string } | null;

const perSender = new MemoryLimiter(CLAIM_PER_SENDER_PER_HOUR, 3_600_000);

/** Step 1: send an edit link to an address on the shop's own domain. The address is not stored. */
export async function requestClaim(_prev: FormState, formData: FormData): Promise<FormState> {
  if (formData.get("website")) return { ok: true, message: "Bedankt. Kijk in je inbox." }; // honeypot
  const email = normaliseEmail(formData.get("email"));
  const slug = String(formData.get("shop") ?? "");
  if (!email) return { ok: false, message: "Dit e-mailadres klopt niet. Probeer het nog eens." };
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) return { ok: false, message: "We vinden deze webshop niet." };
  if (!perSender.allow(senderKey(await headers()))) return { ok: false, message: "Je hebt al een paar links aangevraagd. Probeer het over een uur nog eens." };

  try {
    const db = createServiceClient();
    const { data: shop } = await db.from("shops").select("id, name, domain, status, contact_email").eq("slug", slug).maybeSingle();
    if (!shop || !CLAIMABLE_STATUSES.includes(shop.status)) return { ok: false, message: "We vinden deze webshop niet." };
    const to = confirmationRecipient(shop.contact_email, email, shop.domain);
    if (!to) return { ok: false, message: `Gebruik een e-mailadres op ${shop.domain}. Zo weten we dat je bij de webshop hoort.` };

    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    const [{ count: siteWide, error: e1 }, { count: forShop, error: e2 }] = await Promise.all([
      db.from("shop_claims").select("id", { count: "exact", head: true }).gte("created_at", hourAgo),
      db.from("shop_claims").select("id", { count: "exact", head: true }).eq("shop_id", shop.id).gte("created_at", dayAgo),
    ]);
    // A count that failed is not "zero links": without the limits the form could mail a shop without end.
    if (e1 || e2) throw new Error((e1 ?? e2)!.message);
    if ((siteWide ?? 0) >= CLAIM_SITE_WIDE_PER_HOUR) return { ok: false, message: "Het formulier is even druk. Probeer het over een uur nog eens." };
    if ((forShop ?? 0) >= CLAIM_PER_SHOP_PER_DAY) return { ok: false, message: "Voor deze webshop zijn vandaag al links verstuurd. Kijk in de inbox van het adres op je domein." };

    const token = newToken();
    const { data: claim, error } = await db
      .from("shop_claims")
      .insert({ shop_id: shop.id, token_hash: hashToken(token), expires_at: new Date(Date.now() + CLAIM_VALID_DAYS * 86_400_000).toISOString() })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    await sendEmail(to, claimEmail(shop.name, token), `claim/${claim.id}`);
    const where = to === email ? to : `het adres dat op ${shop.domain} staat`;
    return { ok: true, message: `Link verstuurd naar ${where}. Open hem binnen ${CLAIM_VALID_DAYS} dagen.` };
  } catch (err) {
    console.error("claim request failed", err);
    return { ok: false, message: "Er ging iets mis. Probeer het later nog eens of mail ons." };
  }
}

/** Step 2: with a valid link, propose a description. It waits for review; one open proposal per shop. */
export async function submitDescription(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = formData.get("t");
  if (!isTokenShape(token)) return { ok: false, message: "Deze link klopt niet." };
  const text = normaliseDescription(formData.get("description"));
  const problem = descriptionProblem(text);
  if (problem) return { ok: false, message: problem };

  try {
    const db = createServiceClient();
    const { data: claim } = await db.from("shop_claims").select("id, shop_id, expires_at, verified_at").eq("token_hash", hashToken(token)).maybeSingle();
    if (!claim || new Date(claim.expires_at) < new Date()) return { ok: false, message: "Deze link is verlopen. Vraag een nieuwe aan via de pagina van je webshop." };
    if (!claim.verified_at) await db.from("shop_claims").update({ verified_at: new Date().toISOString() }).eq("id", claim.id);

    const { data: open } = await db.from("shop_edits").select("id").eq("shop_id", claim.shop_id).eq("status", "pending").maybeSingle();
    const { error } = open
      ? await db.from("shop_edits").update({ description_nl: text, claim_id: claim.id, created_at: new Date().toISOString() }).eq("id", open.id)
      : await db.from("shop_edits").insert({ shop_id: claim.shop_id, claim_id: claim.id, description_nl: text });
    if (error) throw new Error(error.message);
    return { ok: true, message: "Bedankt. We bekijken je tekst binnen 2 werkdagen; daarna staat hij op de pagina van je webshop." };
  } catch (err) {
    console.error("claim edit failed", err);
    return { ok: false, message: "Er ging iets mis. Probeer het later nog eens." };
  }
}

const photoPerSender = new MemoryLimiter(10, 3_600_000);

/** With a valid claim link, upload one shop photo. It waits for a person in /admin/fotos; one open upload per shop. */
export async function submitPhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = formData.get("t");
  if (!isTokenShape(token)) return { ok: false, message: "Deze link klopt niet." };
  const file = formData.get("photo");
  const problem = uploadProblem(file instanceof File ? file : null, formData.get("rights"), formData.get("no_people"));
  if (problem) return { ok: false, message: problem };
  if (!photoPerSender.allow(senderKey(await headers()))) return { ok: false, message: "Je hebt al een paar foto's gestuurd. Probeer het over een uur nog eens." };

  try {
    const db = createServiceClient();
    const { data: claim } = await db.from("shop_claims").select("id, shop_id, expires_at, verified_at").eq("token_hash", hashToken(token)).maybeSingle();
    if (!claim || new Date(claim.expires_at) < new Date()) return { ok: false, message: "Deze link is verlopen. Vraag een nieuwe aan via de pagina van je webshop." };

    const { data: open, error: openError } = await db.from("shop_photo_edits").select("id, path").eq("shop_id", claim.shop_id).eq("status", "pending").maybeSingle();
    if (openError) {
      if (openError.code === "42P01" || openError.code === "PGRST205") return { ok: false, message: "Foto's insturen kan nog niet. Probeer het later nog eens." };
      throw new Error(openError.message);
    }

    const photo = await processPhoto(Buffer.from(await (file as File).arrayBuffer()));
    if (!photo.ok) return { ok: false, message: photo.message };
    if (!claim.verified_at) await db.from("shop_claims").update({ verified_at: new Date().toISOString() }).eq("id", claim.id);

    const path = photoPath(claim.shop_id, crypto.randomUUID());
    const { error: upError } = await db.storage.from(UPLOAD_BUCKET).upload(path, photo.data, { contentType: "image/webp", upsert: false });
    if (upError) throw new Error(upError.message);
    const row = { claim_id: claim.id, path, width: photo.width, height: photo.height, rights_confirmed: true, no_people_confirmed: true };
    const { error } = open
      ? await db.from("shop_photo_edits").update({ ...row, created_at: new Date().toISOString() }).eq("id", open.id)
      : await db.from("shop_photo_edits").insert({ ...row, shop_id: claim.shop_id });
    if (error) {
      await db.storage.from(UPLOAD_BUCKET).remove([path]);
      throw new Error(error.message);
    }
    if (open) await db.storage.from(UPLOAD_BUCKET).remove([open.path]); // the replaced upload
    return { ok: true, message: "Bedankt. We bekijken je foto binnen 2 werkdagen; daarna staat hij op de pagina van je webshop." };
  } catch (err) {
    console.error("photo upload failed", err);
    return { ok: false, message: "Er ging iets mis. Probeer het later nog eens." };
  }
}

/** Badge checkout from the claim link: the token proves the buyer reads mail on the shop's domain. */
export async function startBadgeCheckout(formData: FormData) {
  const token = formData.get("t");
  const plan = formData.get("plan");
  const config = checkoutConfig();
  if (!isTokenShape(token) || (plan !== "month" && plan !== "year") || !config) redirect("/geverifieerd?fout=1");
  let target = "/geverifieerd?fout=1";
  try {
    const db = createServiceClient();
    const { data: claim } = await db.from("shop_claims").select("shop_id, expires_at").eq("token_hash", hashToken(token)).maybeSingle();
    const { data: shop } = claim
      ? await db.from("shops").select("id, status, score, verified_badge_until").eq("id", claim.shop_id).single()
      : { data: null };
    // Eligibility is checked here, before Stripe, so a shop that may not have the badge can never pay for one.
    const block = checkoutBlock(claim, shop);
    if (block) target = `/geverifieerd?fout=${block}`;
    else if (shop) target = (await createBadgeCheckout(shop.id, plan, config, SITE.url)) ?? target;
  } catch (err) {
    console.error("badge checkout failed", err);
  }
  redirect(target);
}

/** Stripe customer portal from the claim link: cancel, change card, invoices. Same token check as buying. */
export async function openBadgePortal(formData: FormData) {
  const token = formData.get("t");
  const secretKey = process.env.STRIPE_SECRET_KEY ?? "";
  if (!isTokenShape(token) || !/^(sk|rk)_(live|test)_/.test(secretKey)) redirect("/geverifieerd?portaal=fout");
  let url: string | null = null;
  try {
    const db = createServiceClient();
    const { data: claim } = await db.from("shop_claims").select("shop_id, expires_at").eq("token_hash", hashToken(token)).maybeSingle();
    if (claim && new Date(claim.expires_at) >= new Date()) {
      const { data: shop } = await db.from("shops").select("stripe_subscription_id").eq("id", claim.shop_id).single();
      // The return URL carries no claim token: Stripe stores it.
      if (shop?.stripe_subscription_id) url = await createPortalSession(shop.stripe_subscription_id, secretKey, `${SITE.url}/geverifieerd`);
    }
  } catch (err) {
    console.error("badge portal failed", err);
  }
  redirect(url ?? "/geverifieerd?portaal=fout");
}

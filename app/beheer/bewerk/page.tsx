import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BadgeCheckout } from "@/components/badge-checkout";
import { DescriptionForm, PhotoForm } from "@/components/claim-forms";
import { ShopPhoto } from "@/components/shop-photo";
import { publicPhotoUrl } from "@/lib/photos/core";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { hashToken, isTokenShape } from "@/lib/newsletter/core";
import { createServiceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Je webshop aanpassen", robots: { index: false } };

type Search = Promise<{ t?: string }>;

async function Body({ searchParams }: { searchParams: Search }) {
  const { t } = await searchParams;
  if (!isTokenShape(t) || !process.env.SUPABASE_SERVICE_ROLE_KEY) return <LinkProblem text="Deze link werkt niet. Open de link uit je mail opnieuw; kopieer hem helemaal als hij over twee regels staat." />;
  const db = createServiceClient();
  const { data: claim } = await db.from("shop_claims").select("shop_id, expires_at").eq("token_hash", hashToken(t)).maybeSingle();
  // An unknown token is usually a link cut off in the mail, not an expired one.
  if (!claim) return <LinkProblem text="Deze link werkt niet of is verlopen. Open de link uit je mail opnieuw, of vraag gratis een nieuwe aan op de pagina van je webshop." />;
  if (new Date(claim.expires_at) < new Date()) return <LinkProblem text="Deze link is verlopen. Vraag gratis een nieuwe aan op de pagina van je webshop." />;
  const { data: shop } = await db.from("shops").select("name, description_nl, status, score, verified_badge_until, stripe_subscription_id").eq("id", claim.shop_id).single();
  const { data: open } = await db.from("shop_edits").select("description_nl").eq("shop_id", claim.shop_id).eq("status", "pending").maybeSingle();
  // Missing tables (migration 0027 not run yet) read as "no photo, uploads closed".
  const { data: photo, error: photoError } = await db.from("shop_photos").select("path").eq("shop_id", claim.shop_id).maybeSingle();
  const { data: openPhoto } = photoError ? { data: null } : await db.from("shop_photo_edits").select("id").eq("shop_id", claim.shop_id).eq("status", "pending").maybeSingle();
  return (
    <>
      <p>
        Pas de beschrijving en foto van <strong>{shop?.name}</strong> aan. We bekijken alles voordat het online komt; je score verandert er niet door.
      </p>
      <h2 className="text-xl font-semibold">Beschrijving</h2>
      {open && <p className="text-sm text-muted-foreground">Er ligt al een tekst van je ter controle. Stuur je een nieuwe, dan vervangt die de vorige.</p>}
      <DescriptionForm token={t} current={open?.description_nl ?? shop?.description_nl ?? ""} />
      <h2 className="text-xl font-semibold">Foto</h2>
      {photoError ? (
        <p className="text-muted-foreground">Foto&apos;s insturen kan binnenkort.</p>
      ) : (
        <>
          <ShopPhoto name={shop?.name ?? ""} src={publicPhotoUrl(photo?.path)} variant="hero" className="max-h-60" />
          {openPhoto && <p className="text-sm text-muted-foreground">Er ligt al een foto van je ter controle. Stuur je een nieuwe, dan vervangt die de vorige.</p>}
          <PhotoForm token={t} />
        </>
      )}
      {shop && <BadgeCheckout token={t} shop={shop} hasSubscription={Boolean(shop.stripe_subscription_id)} />}
    </>
  );
}

function LinkProblem({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3">
      <p>{text}</p>
      <Link href="/zoeken" className="inline-flex h-11 items-center justify-center self-start rounded-md border px-4 font-medium">
        Zoek je webshop
      </Link>
    </div>
  );
}

export default function Page(props: { searchParams: Search }) {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-8 flex flex-col gap-4">
        <h1 className="text-2xl font-bold">Je webshop aanpassen</h1>
        <Suspense>
          <Body {...props} />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}

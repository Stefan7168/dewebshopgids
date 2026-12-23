import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ClaimRequestForm } from "@/components/claim-forms";
import { CopyCode } from "@/components/copy-code";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { listedEmbed } from "@/lib/badge/svg";
import { CLAIMABLE_STATUSES, CLAIM_VALID_DAYS } from "@/lib/claims/core";
import { photosOpen } from "@/lib/photos/open";
import { SITE } from "@/lib/site";
import { createServiceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Je webshop beheren", robots: { index: false } };

type Search = Promise<{ shop?: string }>;

async function Body({ searchParams }: { searchParams: Search }) {
  const { shop: slug } = await searchParams;
  const shop =
    slug && /^[a-z0-9-]{1,100}$/.test(slug) && process.env.SUPABASE_SERVICE_ROLE_KEY
      ? (await createServiceClient().from("shops").select("slug, name, domain, status").eq("slug", slug).maybeSingle()).data
      : null;
  if (slug && (!shop || !CLAIMABLE_STATUSES.includes(shop.status))) {
    // Came from a shop page, so "open it via the shop page" would send them in a circle.
    return (
      <p>
        We kunnen deze pagina nu niet voor deze webshop openen. Mail je nieuwe beschrijving vanaf een adres op je eigen domein naar{" "}
        <a href={`mailto:${SITE.email}`} className="underline">{SITE.email}</a>.
      </p>
    );
  }
  if (!shop) {
    return (
      <p>
        Zoek eerst je webshop op. Onderaan de pagina van je webshop staat &ldquo;Is dit jouw webshop?&rdquo;.{" "}
        <Link href="/zoeken" className="underline">
          Zoek je webshop
        </Link>
      </p>
    );
  }
  const what = (await photosOpen()) ? "je beschrijving en foto" : "je beschrijving";
  return (
    <>
      <p>
        Hoort <strong>{shop.name}</strong> bij jou? Dan pas je zelf {what} aan. Gratis, en zonder account.
      </p>
      <ol className="flex list-decimal flex-col gap-1 pl-5">
        <li>Vul hieronder een e-mailadres op {shop.domain} in.</li>
        <li>Open de link uit de mail. Die werkt {CLAIM_VALID_DAYS} dagen.</li>
        <li>Pas {what} aan. Wij kijken alles na; binnen 2 werkdagen staat het online.</li>
      </ol>
      <ClaimRequestForm slug={shop.slug} domain={shop.domain} />
      <p className="text-sm text-muted-foreground">
        Je score en je plek in de lijsten veranderen hier niet door. Klopt er een gegeven niet? Vraag dan een{" "}
        <Link href={`/herbeoordeling?shop=${shop.slug}`} rel="nofollow" className="underline">
          herbeoordeling
        </Link>{" "}
        aan. Met dezelfde link kun je ook de{" "}
        <Link href="/geverifieerd" className="underline">
          badge Geverifieerd
        </Link>{" "}
        nemen.
      </p>
      <section className="flex flex-col gap-2 border-t pt-6">
        <h2 className="text-xl font-semibold">Vermelding op je eigen site</h2>
        <p>
          Wil je laten zien dat je in De Webshopgids staat? Plak deze code op je site. Het is gratis en niet verplicht, en het verandert niets aan je score
          of je plaats in de lijsten.
        </p>
        <CopyCode code={listedEmbed(shop.slug)} label="Code voor je site" />
        {shop.status === "prenotified" && (
          <p className="text-sm text-muted-foreground">De afbeelding verschijnt zodra je pagina in de gids staat.</p>
        )}
      </section>
    </>
  );
}

export default function Page(props: { searchParams: Search }) {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-8 flex flex-col gap-4">
        <h1 className="text-2xl font-bold">Je webshop beheren</h1>
        <Suspense>
          <Body {...props} />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}

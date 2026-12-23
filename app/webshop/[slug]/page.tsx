import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { NewsletterForm } from "@/components/newsletter-form";
import { ShopList } from "@/components/shop-list";
import { ScoreBadge } from "@/components/score-badge";
import { ScoreBreakdown } from "@/components/score-breakdown";
import { compareHref } from "@/lib/shops/compare";
import { ShopPhoto } from "@/components/shop-photo";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { KEURMERK_PAGES } from "@/lib/keurmerk/pages";
import { signupHeadline } from "@/lib/newsletter/core";
import { rootSlugOf } from "@/lib/shops/present";
import { cachedToday, getCategories, getPublishedShops, getShop } from "@/lib/shops/data";
import { getEarnedSubScores } from "@/lib/shops/evidence";
import { getScoreChanges } from "@/lib/shops/score-history";
import { dutchDate } from "@/lib/shops/score-history-rules";
import { countryName, hasVerifiedBadge, keurmerkText, onlineSince, priceLevelText, productCountText, scoreDisplay, shopPhotoUrl, similarShops, type Category, type PublicShop } from "@/lib/shops/present";
import { shopAnswer, shopQuestion } from "@/lib/seo/shop-answer";
import { shopDescription, shopTitle } from "@/lib/seo/shop-meta";
import { getLastChecked } from "@/lib/shops/last-checked";
import { SITE } from "@/lib/site";
import { robotsFor, shopIndexable } from "@/lib/seo/index-gate";
import { getIndexStage } from "@/lib/seo/index-stage";
import { PageLoading } from "@/components/page-loading";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const shop = await getShop((await params).slug);
  if (!shop) return { title: "Webshop niet gevonden", robots: { index: false } };
  return {
    title: shopTitle(shop),
    description: shopDescription(shop),
    alternates: { canonical: `${SITE.url}/webshop/${shop.slug}` },
    // Live for visitors, for Google only once the publish job's index gate marked it (migration 0028).
    robots: robotsFor(shopIndexable(await getIndexStage(), shop)),
  };
}

async function EarnedSubScores({ shop }: { shop: PublicShop }) {
  const display = scoreDisplay(shop);
  if (display.kind !== "number") return null;
  const earned = await getEarnedSubScores(shop.id);
  if (earned.length === 0) return null;
  return <ScoreBreakdown shop={shop} total={display.value} earned={earned} />;
}

/** The last check date; the visible answer itself renders without waiting. No FAQPage markup (indexing plan). */
async function LastChecked({ shop }: { shop: PublicShop }) {
  const checkedOn = await getLastChecked(shop.id);
  return checkedOn ? <p className="text-sm text-muted-foreground">Laatst gecontroleerd op {dutchDate(checkedOn)}</p> : null;
}

async function ScoreHistory({ shop }: { shop: PublicShop }) {
  const display = scoreDisplay(shop);
  if (display.kind !== "number") return null;
  const changes = await getScoreChanges(shop.id, display.value);
  if (changes.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">Scoreverloop</h2>
      <ol className="flex flex-col gap-1 text-sm">
        {changes.map((c) => (
          <li key={c.date} className="flex justify-between gap-4 border-b py-2 last:border-b-0">
            <span className="text-muted-foreground">
              {dutchDate(c.date)}
              {c.newMethod && " (nieuwe versie van de methode)"}
            </span>
            <span className="font-medium">{c.total}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">
        De score verandert als we nieuwe gegevens vinden op de site van de webshop of als we de methode aanpassen.{" "}
        <Link href="/hoe-wij-beoordelen" className="underline">
          Zo beoordelen wij
        </Link>
      </p>
    </section>
  );
}

async function SimilarShops({ shop, categories }: { shop: PublicShop; categories: Category[] }) {
  const similar = similarShops(shop, await getPublishedShops(), categories);
  if (similar.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">Vergelijkbare webshops</h2>
      <ShopList shops={similar} listName={`Vergelijkbare webshops voor ${shop.name}`} />
      <div className="flex flex-col gap-1 text-sm">
        <span className="text-muted-foreground">Zet {shop.name} naast:</span>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {similar.map((s) => (
            <li key={s.id}>
              <Link href={compareHref(shop.slug, s.slug)} rel="nofollow" className="underline">
                {s.name}
              </Link>
            </li>
          ))}
          <li>
            <Link href={compareHref(shop.slug)} rel="nofollow" className="underline">
              Een andere webshop
            </Link>
          </li>
        </ul>
      </div>
    </section>
  );
}

async function ShopDetails({ params }: Props) {
  const { slug } = await params;
  const [shop, today] = await Promise.all([getShop(slug), cachedToday()]);
  if (!shop) notFound();
  const categories = await getCategories();
  const category = categories.find((c) => c.id === shop.category_id);
  const parent = category?.parent_id ? categories.find((c) => c.id === category.parent_id) : undefined;
  const crumbs = [parent, category].filter((c) => c !== undefined);

  const facts: [string, string | null][] = [
    ["Online sinds", onlineSince(shop.domain_first_seen)],
    ["Assortiment", productCountText(shop.product_count_est)],
    ["Keurmerk", keurmerkText(shop)],
    ["Prijsniveau", priceLevelText(shop.price_level)],
    ["Winkel", shop.has_physical_store ? (shop.store_city ? `Fysieke winkel in ${shop.store_city}` : "Heeft een fysieke winkel") : null],
    ["Verzendt vanuit", countryName(shop.ships_from_country)],
  ];

  return (
    <article className="flex flex-col gap-6">
      <nav aria-label="Kruimelpad" className="text-sm text-muted-foreground flex flex-wrap gap-1">
        <Link href="/" className="underline">Home</Link>
        {crumbs.map((c) => (
          <span key={c.id}>
            / <Link href={`/categorie/${c.slug}`} className="underline">{c.name_nl}</Link>
          </span>
        ))}
      </nav>
      <div className="flex gap-4 items-start">
        <ScoreBadge shop={shop} size="lg" />
        <div className="min-w-0 flex flex-col gap-1">
          <h1 className="text-2xl font-bold break-words">{shop.name}</h1>
          <p className="text-muted-foreground break-words">{shop.domain}</p>
          {scoreDisplay(shop).kind !== "label" && <p className="text-sm text-muted-foreground">Echtheidsscore van 1 tot 100</p>}
          {hasVerifiedBadge(shop, today) && (
            <p className="text-sm">
              <span className="rounded-full border px-2 py-0.5 font-medium">Geverifieerd</span>{" "}
              <span className="text-muted-foreground">
                Deze shop betaalt voor de badge. Dat verandert niets aan de score of de volgorde.{" "}
                <Link href="/geverifieerd/controle" className="underline">
                  Wat we controleren
                </Link>
              </span>
            </p>
          )}
        </div>
      </div>
      <ShopPhoto name={shop.name} src={shopPhotoUrl(shop)} variant="hero" className="max-h-80" />
      <section aria-labelledby="kort-antwoord" className="flex flex-col gap-1 rounded-lg border p-4">
        <h2 id="kort-antwoord" className="font-semibold">{shopQuestion(shop)}</h2>
        <p>
          {shopAnswer(shop)}{" "}
          <Link href="/hoe-wij-beoordelen" className="underline text-sm">
            Zo beoordelen wij
          </Link>
        </p>
        <Suspense fallback={null}>
          <LastChecked shop={shop} />
        </Suspense>
      </section>
      {shop.description_nl && (
        <div className="flex flex-col gap-1">
          <p>{shop.description_nl}</p>
          {/* How the text was made (Google: say so where readers would wonder). Only when we know. */}
          {shop.description_by === "ai" && (
            <p className="text-sm text-muted-foreground">Door AI samengevat uit de eigen site van de webshop en door ons nagelezen.</p>
          )}
          {shop.description_by === "owner" && <p className="text-sm text-muted-foreground">Tekst van de webshop zelf, door ons nagelezen.</p>}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <a
          href={`/go/${shop.slug}`}
          rel="sponsored nofollow"
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-6 font-medium text-primary-foreground hover:bg-primary/90"
        >
          Naar de webshop
        </a>
        <p className="text-sm text-muted-foreground">
          Wij ontvangen soms een vergoeding als je via onze links iets koopt. Dat heeft geen invloed op de score of de volgorde.
        </p>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Feiten</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {facts
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
        {shop.keurmerk_status === "verified" &&
          KEURMERK_PAGES.filter((p) => shop.keurmerk.includes(p.key)).map((p) => (
            <Link key={p.slug} href={`/keurmerk/${p.slug}`} className="text-sm underline">
              Meer webshops met {p.name}
            </Link>
          ))}
      </section>
      <Suspense fallback={null}>
        <EarnedSubScores shop={shop} />
      </Suspense>
      <Suspense fallback={null}>
        <ScoreHistory shop={shop} />
      </Suspense>
      <p className="text-sm text-muted-foreground">
        {shop.status === "disputed" ? "Deze score wordt opnieuw beoordeeld na een vraag over de gegevens." : "Klopt er iets niet?"}{" "}
        <Link href={`/herbeoordeling?shop=${shop.slug}`} rel="nofollow" className="underline">
          Vraag een herbeoordeling aan
        </Link>
        {" of laat deze webshop verwijderen."}
      </p>
      <section aria-labelledby="eigenaar" className="flex flex-col gap-2 rounded-lg border bg-card p-4">
        <h2 id="eigenaar" className="font-semibold">Is dit jouw webshop?</h2>
        <p className="text-sm text-muted-foreground">
          Pas gratis je eigen beschrijving aan. Je score en je plek in de lijsten veranderen er niet door.
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link
            href={`/beheer?shop=${shop.slug}`}
            rel="nofollow"
            className="inline-flex h-11 items-center justify-center rounded-md border border-primary px-4 font-medium text-primary hover:bg-secondary"
          >
            Je pagina beheren
          </Link>
          <Link href="/geverifieerd" className="inline-flex min-h-11 items-center text-sm underline">
            Over de badge Geverifieerd
          </Link>
        </div>
      </section>
      <Suspense fallback={null}>
        <SimilarShops shop={shop} categories={categories} />
      </Suspense>
      <NewsletterForm headline={signupHeadline(undefined, [rootSlugOf(shop.category_id, categories)])} source={`/webshop/${shop.slug}`} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${SITE.url}/` },
            ...crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 2, name: c.name_nl, item: `${SITE.url}/categorie/${c.slug}` })),
            { "@type": "ListItem", position: crumbs.length + 2, name: shop.name, item: `${SITE.url}/webshop/${shop.slug}` },
          ],
        }}
      />
    </article>
  );
}

export default function ShopPage(props: Props) {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-8">
        <Suspense fallback={<PageLoading />}>
          <ShopDetails {...props} />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}

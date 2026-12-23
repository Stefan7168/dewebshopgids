import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { liveTopics } from "@/lib/beste/topics";
import { NewsletterForm } from "@/components/newsletter-form";
import { ShopList } from "@/components/shop-list";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getCategories, getPopularity, getPublishedShops } from "@/lib/shops/data";
import { signupHeadline } from "@/lib/newsletter/core";
import { popularityExplanation, popularShops, promotedRoots, rankShops, shopsInCategory, siteScope } from "@/lib/shops/present";
import { SITE } from "@/lib/site";

const TOP_N = 10;

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home() {
  const [categories, shops, ranks] = await Promise.all([getCategories(), getPublishedShops(), getPopularity()]);
  const roots = promotedRoots(categories, shops);
  const { headline, scope } = siteScope(roots);
  // Both lists only show shops of promoted main categories, so a hidden category stays hidden here too.
  const visible = roots.flatMap((r) => shopsInCategory(shops, r, categories));
  const top = rankShops(visible).slice(0, TOP_N);
  const popular = popularShops(visible, ranks, TOP_N);
  // Only lists inside a promoted root, so a hidden category (plan: under 30 shops) stays hidden.
  const rootIds = new Set(roots.map((c) => c.id));
  const lists = liveTopics(shops, categories).filter((t) => {
    const c = categories.find((x) => x.slug === t.categorySlug);
    return c !== undefined && rootIds.has(c.parent_id ?? c.id);
  });

  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-8 flex flex-col gap-8">
        <section className="flex flex-col gap-3">
          <h1 className="text-4xl text-primary sm:text-5xl">{headline}</h1>
          <p className="text-lg leading-relaxed">
            Nederlandse webshops voor {scope}, gecontroleerd op feiten: hoe lang ze online zijn, hoeveel producten ze
            hebben, welk keurmerk ze echt hebben, en een echtheidsscore van 1 tot 100.
          </p>
          <p className="text-sm text-muted-foreground">
            Elke score rekenen we uit met een vast model op basis van wat letterlijk op de site staat.{" "}
            <Link href="/over" className="underline">Over ons</Link>
          </p>
          <div className="mt-2 flex flex-wrap gap-3">
            <Link
              href="/top-25"
              className="inline-flex min-h-12 items-center rounded-md bg-primary px-5 font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Bekijk de top 25
            </Link>
            <Link
              href="/zoeken"
              className="inline-flex min-h-12 items-center rounded-md border border-primary/40 bg-card px-5 font-medium text-primary hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Zoek een webshop
            </Link>
          </div>
        </section>
        {roots.map((root) => {
          const subs = categories.filter((c) => c.parent_id === root.id);
          if (subs.length === 0) return null;
          return (
            <section key={root.id} className="flex flex-col gap-3">
              <h2 className="text-xl font-semibold">
                <Link href={`/categorie/${root.slug}`} className="hover:underline">
                  {root.name_nl}
                </Link>
              </h2>
              <ul className="grid grid-cols-2 gap-2">
                {subs.map((c) => (
                  <li key={c.id}>
                    <Link href={`/categorie/${c.slug}`} className="flex h-full flex-col rounded-lg border bg-card p-3 transition-colors hover:border-primary/60">
                      <span className="font-medium">{c.name_nl}</span>
                      <span className="text-sm text-muted-foreground">{shopsInCategory(shops, c, categories).length} webshops</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Hoogste echtheidsscore</h2>
          <ShopList shops={top} listName="Webshops met de hoogste echtheidsscore" />
        </section>
        {popular.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold">Meest bezocht deze maand</h2>
            <ShopList shops={popular} listName="Meest bezochte webshops deze maand" disclosure={popularityExplanation()} />
          </section>
        )}
        {lists.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold">Lijsten</h2>
            <ul className="flex flex-col gap-2">
              {lists.map((t) => (
                <li key={t.slug}>
                  <Link href={`/beste/webshops-${t.slug}`} className="inline-flex min-h-11 items-center underline">
                    {t.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p>
          Elke donderdag zetten we 5 webshops op een rij in <Link href="/gids" className="underline">de wekelijkse webshopgids</Link>.
        </p>
        <NewsletterForm headline={signupHeadline(undefined, roots.map((r) => r.slug))} source="/" />
      </main>
      <SiteFooter />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "WebSite", name: SITE.name, url: `${SITE.url}/`, inLanguage: "nl-NL" },
            { "@type": "Organization", name: SITE.legalName ?? SITE.name, url: `${SITE.url}/`, email: SITE.email },
          ],
        }}
      />
    </div>
  );
}

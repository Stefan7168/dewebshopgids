import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { FaqSection } from "@/components/faq-section";
import { FeaturedBlock } from "@/components/featured-block";
import { ShopFilterBar } from "@/components/shop-filters";
import { ShopList } from "@/components/shop-list";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { liveTopics } from "@/lib/beste/topics";
import { CATEGORY_CONTENT } from "@/lib/categories/content";
import { categoryTitle, freshnessLine, lastUpdated } from "@/lib/categories/freshness";
import { featuredFor } from "@/lib/featured/select";
import { getCategories, getFeaturedPlacements, getPublishedShops } from "@/lib/shops/data";
import { applyFilters, hasFilters, parseFilters } from "@/lib/shops/filters";
import { MIN_SHOPS_TO_INDEX, promotedRoots, rankShops, rootSlugOf, shopsInCategory } from "@/lib/shops/present";
import { SITE } from "@/lib/site";
import { categoryStageOk, robotsFor } from "@/lib/seo/index-gate";
import { getIndexStage } from "@/lib/seo/index-stage";
import { PageLoading } from "@/components/page-loading";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function load(slug: string) {
  const [categories, shops, placements] = await Promise.all([getCategories(), getPublishedShops(), getFeaturedPlacements()]);
  const category = categories.find((c) => c.slug === slug);
  if (!category) return null;
  return {
    category,
    categories,
    parent: category.parent_id ? categories.find((c) => c.id === category.parent_id) : undefined,
    children: categories.filter((c) => c.parent_id === category.id),
    shops: rankShops(shopsInCategory(shops, category, categories)),
    allShops: shops,
    featured: featuredFor(category, shops, placements),
  };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const data = await load((await params).slug);
  if (!data) return { title: "Categorie niet gevonden", robots: { index: false } };
  const { category, shops } = data;
  const filtered = hasFilters(parseFilters(await searchParams));
  return {
    title: category.seo_title ?? categoryTitle(category.name_nl, CATEGORY_CONTENT[category.slug]?.searchTitle, shops.length),
    description: category.intro_nl ?? `Webshops in ${category.name_nl.toLowerCase()} met de hoogste echtheidsscore, met keurmerk en feiten per shop.`,
    alternates: { canonical: `${SITE.url}/categorie/${category.slug}` },
    // A filtered view is not a separate page for search engines; the canonical is the full list.
    robots: robotsFor(
      !filtered && shops.length >= MIN_SHOPS_TO_INDEX && categoryStageOk(await getIndexStage(), rootSlugOf(category.id, data.categories)),
    ),
  };
}

/** Everything above the filters. It needs no search params, so it is part of the cached page render
 * and the intro (the largest paint on a phone) arrives with the first HTML instead of streaming later. */
async function CategoryHeader({ params }: Pick<Props, "params">) {
  const data = await load((await params).slug);
  if (!data) notFound();
  const { category, parent, children, shops, allShops, categories } = data;
  const content = CATEGORY_CONTENT[category.slug];
  const updatedOn = lastUpdated(shops);
  return (
    <>
      <nav aria-label="Kruimelpad" className="text-sm text-muted-foreground flex flex-wrap gap-1">
        <Link href="/" className="underline">Home</Link>
        {parent && (
          <span>
            / <Link href={`/categorie/${parent.slug}`} className="underline">{parent.name_nl}</Link>
          </span>
        )}
      </nav>
      <h1 className="text-2xl font-bold">{category.name_nl}</h1>
      {shops.length > 0 && <p className="text-sm text-muted-foreground">{freshnessLine(shops.length, updatedOn)}</p>}
      {content ? content.intro.map((p) => <p key={p}>{p}</p>) : category.intro_nl && <p>{category.intro_nl}</p>}
      {children.length > 0 && (
        <nav aria-label="Subcategorieën" className="flex flex-wrap gap-2">
          {children.map((c) => {
            const count = shopsInCategory(allShops, c, categories).length;
            // An empty subcategory is a dead end for a shopper.
            if (count === 0) return null;
            return (
              <Link key={c.id} href={`/categorie/${c.slug}`} className="rounded-full border px-3 py-2 text-sm hover:bg-muted">
                {c.name_nl} ({count})
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}

async function CategoryDetails({ params, searchParams }: Props) {
  const data = await load((await params).slug);
  if (!data) notFound();
  const { category, parent, shops, allShops, categories, featured } = data;
  const filters = parseFilters(await searchParams);
  const shown = applyFilters(shops, filters);
  const crumbs = [parent, category].filter((c) => c !== undefined);
  const content = CATEGORY_CONTENT[category.slug];
  const updatedOn = lastUpdated(shops);
  // Internal link block: sibling subcategories with shops, or for a main category the other promoted
  // main categories (hidden ones stay unlinked until they have enough shops).
  const siblings = (category.parent_id ? categories : promotedRoots(categories, allShops)).filter(
    (c) => c.id !== category.id && c.parent_id === category.parent_id && shopsInCategory(allShops, c, categories).length > 0,
  );
  // Lists for this category and its subcategories.
  const lists = liveTopics(allShops, categories).filter((t) => {
    const c = categories.find((x) => x.slug === t.categorySlug);
    return c !== undefined && (c.id === category.id || c.parent_id === category.id);
  });

  return (
    <>
      <FeaturedBlock shops={featured} />
      {shops.length > 0 && (
        <ShopFilterBar path={`/categorie/${category.slug}`} filters={filters} shown={shown.length} total={shops.length} />
      )}
      {shops.length > 0 && shown.length === 0 ? (
        <p className="text-muted-foreground">Geen webshops met deze filters. Zet een filter uit om meer te zien.</p>
      ) : (
        <ShopList shops={shown} listName={`Webshops in ${category.name_nl}`} />
      )}
      {lists.length > 0 && (
        <nav aria-label="Lijsten" className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Lijsten</h2>
          {lists.map((t) => (
            <Link key={t.slug} href={`/beste/webshops-${t.slug}`} className="inline-flex min-h-11 items-center underline">
              {t.title}
            </Link>
          ))}
        </nav>
      )}
      {content && <FaqSection faqs={content.faq} />}
      {siblings.length > 0 && (
        <nav aria-label={category.parent_id ? "Andere subcategorieën" : "Andere categorieën"} className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{category.parent_id ? `Meer in ${parent?.name_nl ?? "deze categorie"}` : "Andere categorieën"}</h2>
          {siblings.map((c) => (
            <Link key={c.id} href={`/categorie/${c.slug}`} className="inline-flex min-h-11 items-center underline">
              {c.name_nl}
            </Link>
          ))}
        </nav>
      )}
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${SITE.url}/` },
            ...crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 2, name: c.name_nl, item: `${SITE.url}/categorie/${c.slug}` })),
          ],
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: category.name_nl,
          url: `${SITE.url}/categorie/${category.slug}`,
          ...(updatedOn ? { dateModified: updatedOn } : {}),
        }}
      />
    </>
  );
}

export default function CategoryPage(props: Props) {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-8">
        <div className="flex flex-col gap-6">
          <Suspense fallback={<PageLoading />}>
            <CategoryHeader params={props.params} />
            <Suspense fallback={<PageLoading />}>
              <CategoryDetails {...props} />
            </Suspense>
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

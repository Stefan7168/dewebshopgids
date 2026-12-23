import type { MetadataRoute } from "next";
import { liveTopics } from "@/lib/beste/topics";
import { getGuides } from "@/lib/guide/data";
import { indexableKeurmerkPages, keurmerkShops } from "@/lib/keurmerk/pages";
import { besteStageOk, categoryStageOk, guideIndexable, keurmerkStageOk, shopIndexable, staticIndexable } from "@/lib/seo/index-gate";
import { getIndexStage } from "@/lib/seo/index-stage";
import { getCategories, getPublishedShops } from "@/lib/shops/data";
import { lastChanged, newestUpdate, sitemapCategories } from "@/lib/seo/sitemap";
import { rootSlugOf, shopsInCategory } from "@/lib/shops/present";
import { SITE } from "@/lib/site";

// Plan v3 section 9 and the indexing plan (2026-12-23): only pages that may be indexed at the current
// index stage. Stage 0 (the default) gives an empty sitemap. Hidden main categories (under 30 shops) and
// their lists stay out. lastmod is the last change to a shown fact (data_changed_at), not the last crawl.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [stage, categories, shops, guides] = await Promise.all([getIndexStage(), getCategories(), getPublishedShops(), getGuides()]);
  if (!staticIndexable(stage)) return [];
  const listed = sitemapCategories(categories, shops).filter((c) => categoryStageOk(stage, rootSlugOf(c.id, categories)));
  const lastmod = (slug: string) => newestUpdate(shopsInCategory(shops, listed.find((c) => c.slug === slug)!, categories));
  const indexedGuides = guides.filter((g) => guideIndexable(stage, g));
  return [
    { url: `${SITE.url}/`, lastModified: newestUpdate(shops), changeFrequency: "daily", priority: 1 },
    ...["over", "hoe-wij-beoordelen", "informatie-voor-webshops", "geverifieerd", "geverifieerd/controle", "privacy"].map((p) => ({ url: `${SITE.url}/${p}`, changeFrequency: "monthly" as const, priority: 0.3 })),
    ...listed.map((c) => ({ url: `${SITE.url}/categorie/${c.slug}`, lastModified: lastmod(c.slug), changeFrequency: "daily" as const, priority: 0.8 })),
    ...(besteStageOk(stage) ? liveTopics(shops, categories) : [])
      .filter((t) => listed.some((c) => c.slug === t.categorySlug))
      .map((t) => ({ url: `${SITE.url}/beste/webshops-${t.slug}`, lastModified: lastmod(t.categorySlug), changeFrequency: "weekly" as const, priority: 0.8 })),
    ...(keurmerkStageOk(stage) ? indexableKeurmerkPages(shops) : []).map((p) => ({ url: `${SITE.url}/keurmerk/${p.slug}`, lastModified: newestUpdate(keurmerkShops(p, shops)), changeFrequency: "weekly" as const, priority: 0.6 })),
    ...(besteStageOk(stage) && indexedGuides.length ? [{ url: `${SITE.url}/gids`, lastModified: indexedGuides[0].published_at ?? undefined, changeFrequency: "weekly" as const, priority: 0.7 }] : []),
    ...indexedGuides.map((g) => ({ url: `${SITE.url}/gids/${g.slug}`, lastModified: g.published_at ?? undefined, changeFrequency: "yearly" as const, priority: 0.5 })),
    { url: `${SITE.url}/informatie-voor-webshops/vragen`, changeFrequency: "monthly" as const, priority: 0.3 },
    ...shops.filter((s) => shopIndexable(stage, s)).map((s) => ({ url: `${SITE.url}/webshop/${s.slug}`, lastModified: lastChanged(s), changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}

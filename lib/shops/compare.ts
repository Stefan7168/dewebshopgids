// "Vergelijk 2 webshops" (/vergelijk?a=&b=). Pure rules, so they are unit tested.
// The picker is alphabetical, not by score: it is a choice list, not a ranking.
import { countryName, keurmerkText, onlineSince, priceLevelText, productCountText, rootSlugOf, scoreDisplay, type Category, type PublicShop } from "./present";

/** A shop slug from a query value; anything else (arrays, odd characters, very long) is ignored. */
export function compareSlug(raw: string | string[] | undefined): string | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v && /^[a-z0-9-]{1,80}$/.test(v) ? v : null;
}

/** Shops to compare with: same main category as `shop`, never `shop` itself, by name. Without `shop`: every shop. */
export function compareCandidates<T extends Pick<PublicShop, "id" | "name" | "category_id">>(shop: T | null, shops: T[], categories: Category[]): T[] {
  const root = shop ? rootSlugOf(shop.category_id, categories) : null;
  return shops
    .filter((s) => !shop || (s.id !== shop.id && (root === null || rootSlugOf(s.category_id, categories) === root)))
    .sort((a, b) => a.name.localeCompare(b.name, "nl"));
}

/** The /vergelijk link for two shops. */
export function compareHref(a: string, b?: string): string {
  return b ? `/vergelijk?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}` : `/vergelijk?a=${encodeURIComponent(a)}`;
}

export function scoreText(s: Pick<PublicShop, "score" | "score_label" | "status">): string {
  const d = scoreDisplay(s);
  if (d.kind === "number") return `${d.value} van 100`;
  if (d.kind === "label") return d.text;
  return d.kind === "pending" ? "In beoordeling" : "Nog geen score";
}

/** Fact rows side by side; "Onbekend" where we have no measured value. */
export function compareFacts(shop: PublicShop, categories: Category[]): [string, string][] {
  const cat = categories.find((c) => c.id === shop.category_id)?.name_nl;
  const store = shop.has_physical_store ? (shop.store_city ? `Ja, in ${shop.store_city}` : "Ja") : shop.has_physical_store === false ? "Nee" : null;
  const rows: [string, string | null][] = [
    ["Echtheidsscore", scoreText(shop)],
    ["Categorie", cat ?? null],
    ["Online sinds", onlineSince(shop.domain_first_seen)],
    ["Assortiment", productCountText(shop.product_count_est)],
    ["Keurmerk", keurmerkText(shop)],
    ["Prijsniveau", priceLevelText(shop.price_level)],
    ["Fysieke winkel", store],
    ["Verzendt vanuit", countryName(shop.ships_from_country)],
  ];
  return rows.map(([k, v]) => [k, v ?? "Onbekend"]);
}

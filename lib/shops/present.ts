// Pure presentation rules for public shop data (plan v3 sections 2 and 7).
// No database access here, so the rules are unit tested.
import { publicPhotoUrl } from "../photos/core";
import {
  AUDIT_BAND_MAX,
  FOCUS_POINTS,
  IDENTITY_POINTS,
  KEURMERK_FLOOR,
  LABEL_BELOW,
  MARKETPLACE_LABEL,
  MAX_POINTS,
  ORIGIN_POINTS,
  PATTERN_TOTAL_CAP,
  SCALE_FULL_BELOW,
  SCALE_ZERO_AT,
} from "@/lib/scoring/weights";

/** Columns of the `shops_public` view. */
export type PublicShop = {
  id: string;
  slug: string;
  name: string;
  domain: string;
  category_id: string | null;
  platform: string | null;
  product_count_est: number | null;
  domain_first_seen: string | null;
  keurmerk: string[];
  keurmerk_status: "none" | "unverified" | "verified";
  affiliate_available: boolean;
  price_level: number | null;
  has_physical_store: boolean | null;
  store_city: string | null;
  ships_from_country: string | null;
  score: number | null;
  score_version: string | null;
  score_label: string | null;
  description_nl: string | null;
  verified_badge_until: string | null;
  updated_at: string;
  /** `disputed` shows "In beoordeling" instead of the score (migration 0008). */
  status: "published" | "disputed";
  /** Set by the publish job when the shop passed the index gate (migration 0028). Absent before that runs. */
  indexable_since?: string | null;
  /** Last change to a shown fact (migration 0028), for the sitemap lastmod. Absent before that runs. */
  data_changed_at?: string;
  /** Who wrote description_nl (migration 0029): an approved AI summary or the shop's own text. */
  description_by?: "ai" | "owner" | null;
  /** Hand-checked facts from `shop_tags` (migration 0025), e.g. "vintage". Absent until that runs. */
  tags?: string[];
  /** Approved owner photo in Storage (migration 0027). Absent without one or before that runs. */
  photo_path?: string;
};

export type Category = {
  id: string;
  slug: string;
  name_nl: string;
  parent_id: string | null;
  intro_nl: string | null;
  seo_title: string | null;
  sort_order: number;
};

export type ScoreDisplay =
  | { kind: "number"; value: number }
  | { kind: "label"; text: string }
  | { kind: "pending" }
  | { kind: "none" };

/**
 * With a marketplace pattern the pipeline stores a neutral label; under LABEL_BELOW without one
 * the shop waits for a person and is not published (DECISIONS.md 2026-12-25);
 * LABEL_BELOW..AUDIT_BAND_MAX stores `audit_required` and shows no number until the
 * auditor agrees (the publish job clears the label then).
 */
export function scoreDisplay(s: Pick<PublicShop, "score" | "score_label"> & { status?: PublicShop["status"] }): ScoreDisplay {
  if (s.status === "disputed" || s.score_label === "audit_required") return { kind: "pending" };
  if (s.score_label) return { kind: "label", text: s.score_label };
  if (s.score == null) return { kind: "none" };
  return { kind: "number", value: s.score };
}

/**
 * Category and keurmerk pages with fewer shops stay out of the index, the sitemap and llms.txt.
 * 15, the same bar as /beste lists (MIN_SHOPS_PER_LIST): no thin list pages in Google (DECISIONS.md 2026-12-23).
 */
export const MIN_SHOPS_TO_INDEX = 15;

/** A main category other than the launch one (Wonen) shows on the home page, the header and llms.txt only from this many shops. */
export const MIN_SHOPS_TO_PROMOTE = 30;
export const LAUNCH_ROOT_SLUG = "wonen";

/** Main categories to promote: Wonen always, others once they have MIN_SHOPS_TO_PROMOTE published shops. Their pages stay reachable either way. */
export function promotedRoots<T extends Pick<PublicShop, "category_id">>(categories: Category[], shops: T[]): Category[] {
  return categories.filter(
    (c) => c.parent_id === null && (c.slug === LAUNCH_ROOT_SLUG || shopsInCategory(shops, c, categories).length >= MIN_SHOPS_TO_PROMOTE),
  );
}

/** Slug of the main category a (sub)category belongs to; null when unknown. */
export function rootSlugOf(categoryId: string | null, categories: Pick<Category, "id" | "slug" | "parent_id">[]): string | null {
  const c = categories.find((x) => x.id === categoryId);
  if (!c) return null;
  return c.parent_id ? (categories.find((x) => x.id === c.parent_id)?.slug ?? null) : c.slug;
}

/** Words for each main category in "webshops voor ...". Order follows sort_order. */
const SCOPE_WORDS: Record<string, string[]> = { wonen: ["wonen", "interieur"], "tuin-buiten": ["tuin"], "eten-drinken": ["eten", "drinken"], "sieraden-accessoires": ["sieraden", "accessoires"] };

/** Home page headline and the "webshops voor ..." phrase for the promoted main categories. */
export function siteScope(roots: Pick<Category, "slug">[]): { headline: string; scope: string } {
  const slugs = roots.map((c) => c.slug);
  const words = (slugs.length ? slugs : [LAUNCH_ROOT_SLUG]).flatMap((s) => SCOPE_WORDS[s] ?? []);
  const scope = words.length > 1 ? `${words.slice(0, -1).join(", ")} en ${words[words.length - 1]}` : words.join("");
  const others = slugs.filter((s) => s !== LAUNCH_ROOT_SLUG);
  const headline =
    others.length === 0
      ? "Unieke en betrouwbare woonwinkels"
      : others.length === 1 && others[0] === "tuin-buiten"
        ? "Unieke en betrouwbare webshops voor huis en tuin"
        : "Unieke en betrouwbare Nederlandse webshops";
  return { headline, scope };
}

const RANK_ORDER: Record<ScoreDisplay["kind"], number> = { number: 0, pending: 1, label: 2, none: 3 };

/** Numbered shops by score, high to low; then the rest. Ties and the rest by name. */
export function rankShops<T extends Pick<PublicShop, "score" | "score_label" | "name"> & { status?: PublicShop["status"] }>(shops: T[]): T[] {
  return [...shops].sort((a, b) => {
    const da = scoreDisplay(a);
    const db = scoreDisplay(b);
    if (da.kind !== db.kind) return RANK_ORDER[da.kind] - RANK_ORDER[db.kind];
    if (da.kind === "number" && db.kind === "number" && da.value !== db.value) return db.value - da.value;
    return a.name.localeCompare(b.name, "nl");
  });
}

/** Up to `n` other published shops for "Vergelijkbare webshops": same sub-category first, then the rest of its main category, each part by score. */
export function similarShops<T extends Pick<PublicShop, "id" | "category_id" | "score" | "score_label" | "name"> & { status?: PublicShop["status"] }>(
  shop: Pick<PublicShop, "id" | "category_id">,
  shops: T[],
  categories: Category[],
  n = 3,
): T[] {
  const own = categories.find((c) => c.id === shop.category_id);
  if (!own) return [];
  const root = own.parent_id ? categories.find((c) => c.id === own.parent_id) : own;
  const others = shops.filter((s) => s.id !== shop.id);
  const near = rankShops(others.filter((s) => s.category_id === own.id));
  const wider = root ? rankShops(shopsInCategory(others, root, categories).filter((s) => s.category_id !== own.id)) : [];
  return [...near, ...wider].slice(0, n);
}

/** Shops in this category or any of its direct sub-categories. */
export function shopsInCategory<T extends Pick<PublicShop, "category_id">>(shops: T[], category: Category, all: Category[]): T[] {
  const ids = new Set([category.id, ...all.filter((c) => c.parent_id === category.id).map((c) => c.id)]);
  return shops.filter((s) => s.category_id != null && ids.has(s.category_id));
}

export const KEURMERK_NAMES: Record<string, string> = {
  thuiswinkel: "Thuiswinkel Waarborg",
  webwinkelkeur: "WebwinkelKeur",
  trusted_shops: "Trusted Shops",
  other: "Ander keurmerk",
};

export function keurmerkText(s: Pick<PublicShop, "keurmerk" | "keurmerk_status">): string {
  const names = s.keurmerk.map((k) => KEURMERK_NAMES[k] ?? k).join(", ");
  if (s.keurmerk_status === "verified" && names) return `${names} (gecontroleerd bij de keurmerkorganisatie)`;
  if (s.keurmerk_status === "unverified" && names) return `${names} (vermeld op de site, nog niet gecontroleerd)`;
  return "Geen keurmerk gevonden";
}

export function onlineSince(domainFirstSeen: string | null): string | null {
  if (!domainFirstSeen) return null;
  const year = Number(domainFirstSeen.slice(0, 4));
  return Number.isInteger(year) && year > 1990 ? String(year) : null;
}

export function productCountText(n: number | null): string | null {
  if (n == null) return null;
  if (n < 50) return "Minder dan 50 producten";
  const rounded = n < 1000 ? Math.round(n / 10) * 10 : Math.round(n / 100) * 100;
  return `Ongeveer ${rounded.toLocaleString("nl-NL")} producten`;
}

export const SUB_SCORE_NAMES: Record<keyof typeof MAX_POINTS, string> = {
  maker: "Maker of eigen merk",
  focus: "Focus van het assortiment",
  identity: "Wie zit erachter",
  scale: "Kleinschaligheid",
  origin: "Herkomst",
};

/** The ranking disclosure (art. 6:193e lid 2 BW), built from the live weights so it cannot drift. */
export function rankingExplanation(): string[] {
  return [
    "De volgorde is de echtheidsscore van 1 tot 100, van hoog naar laag. Bij gelijke score staat de naam op alfabet.",
    `De score telt vijf onderdelen op: ${SUB_SCORE_NAMES.maker.toLowerCase()} (max ${MAX_POINTS.maker}), ${SUB_SCORE_NAMES.focus.toLowerCase()} (max ${MAX_POINTS.focus}), ${SUB_SCORE_NAMES.identity.toLowerCase()} (max ${MAX_POINTS.identity}: eigenaar ${IDENTITY_POINTS.has_named_owner}, adres ${IDENTITY_POINTS.has_address}, KvK ${IDENTITY_POINTS.has_kvk}), ${SUB_SCORE_NAMES.scale.toLowerCase()} (max ${MAX_POINTS.scale}: volle punten onder ${SCALE_FULL_BELOW} producten, 0 vanaf ${SCALE_ZERO_AT}) en ${SUB_SCORE_NAMES.origin.toLowerCase()} (max ${MAX_POINTS.origin}).`,
    `Focus: één niche ${FOCUS_POINTS.single_niche}, een paar verwante productgroepen ${FOCUS_POINTS.few_related}, breed ${FOCUS_POINTS.broad}. Herkomst: handgemaakt ${ORIGIN_POINTS.handmade}, eigen atelier ${ORIGIN_POINTS.own_atelier}, gemaakt in Nederland ${ORIGIN_POINTS.made_in_nl}, gemaakt in de EU ${ORIGIN_POINTS.made_in_eu}.`,
    `Een gecontroleerd keurmerk geeft minimaal ${KEURMERK_FLOOR} punten. Een shop met kenmerken van een marktplaats of dropshipping krijgt hoogstens ${PATTERN_TOTAL_CAP} punten.`,
    `Onder ${LABEL_BELOW} punten tonen we het label "${MARKETPLACE_LABEL}" in plaats van een getal. Scores van ${LABEL_BELOW} tot en met ${AUDIT_BAND_MAX} tonen we pas na een tweede controle; tot die tijd staat er "In beoordeling". Die shops staan onder de shops met een getal.`,
    "Elk punt is gebaseerd op een zin die letterlijk op de site van de webshop staat, of op een meting zoals het aantal producten.",
    "Betaling heeft geen invloed op de volgorde.",
  ];
}

/** Shops needed before "Meest bezocht deze maand" shows (DECISIONS.md 2026-10-29). */
export const POPULAR_MIN_SHOPS = 5;

/** Published shops in popularity order; empty below POPULAR_MIN_SHOPS, so a few clicks never make a list. */
export function popularShops(shops: PublicShop[], ranks: { shop_id: string; rank: number }[], n = 10): PublicShop[] {
  const byId = new Map(shops.map((s) => [s.id, s]));
  const list = [...ranks]
    .sort((a, b) => a.rank - b.rank)
    .map((r) => byId.get(r.shop_id))
    .filter((s): s is PublicShop => s !== undefined);
  return list.length < POPULAR_MIN_SHOPS ? [] : list.slice(0, n);
}

/** Disclosure for the popularity list: its order is visits, not the score. */
export function popularityExplanation(): string[] {
  return [
    "De volgorde is het aantal bezoeken via onze site in de afgelopen 30 dagen, van veel naar minder. Dit is niet de echtheidsscore.",
    "We tellen alleen klikken op \"Naar de webshop\" en laten bekende bots weg. Een webshop staat hier pas vanaf 3 bezoeken.",
    "Betaling heeft geen invloed op de volgorde.",
  ];
}

export function priceLevelText(level: number | null): string | null {
  if (level == null || level < 1 || level > 4) return null;
  return ["Voordelig", "Middensegment", "Hoger segment", "Luxe"][level - 1];
}

/** "NL" becomes "Nederland". Unknown or malformed codes return null so the fact is hidden. */
export function countryName(code: string | null): string | null {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return null;
  const name = new Intl.DisplayNames(["nl"], { type: "region" }).of(code.toUpperCase());
  return name && name !== code.toUpperCase() ? name : null;
}

/** The paid "Geverifieerd" badge is active through `verified_badge_until` (a date, inclusive). */
export function hasVerifiedBadge(s: Pick<PublicShop, "verified_badge_until">, today = new Date().toISOString().slice(0, 10)): boolean {
  return s.verified_badge_until != null && s.verified_badge_until >= today;
}

/** The shop's approved owner photo, or null so pages show the empty placeholder. */
export function shopPhotoUrl(shop: Pick<PublicShop, "photo_path">): string | null {
  return publicPhotoUrl(shop.photo_path);
}

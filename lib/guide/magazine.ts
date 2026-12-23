// The gids as a magazine: the page list for the 3D "Blader door de gids" mode, built from the same
// published guide and shops the plain page shows. No new facts: every word comes from the guide body
// or from the public shop data. Pure, so the page order and the per-shop split are tested.
import { parseGuideMarkdown, plainText, type Block } from "./markdown";
import { keurmerkText, onlineSince, productCountText, scoreDisplay, shopPhotoUrl, type Category, type PublicShop } from "../shops/present";
import type { PublicGuide } from "./data";

export type MagazineShop = {
  slug: string;
  name: string;
  domain: string;
  category: string | null;
  city: string | null;
  /** The number on the stamp, or null when the shop shows a label or is in review. */
  score: number | null;
  scoreText: string | null;
  /** Label and value rows, only for facts we have. */
  facts: [string, string][];
  /** The shop's part of the guide body, as plain paragraphs. Falls back to the shop's own description. */
  paragraphs: string[];
  photoUrl: string | null;
};

export type MagazineData = {
  slug: string;
  week: number;
  year: number;
  title: string;
  intro: string | null;
  /** Body paragraphs that belong to no shop: the editors' letter. */
  letter: string[];
  shops: MagazineShop[];
  publisher: string;
};

export type MagazinePage =
  | { kind: "cover" | "letter" | "contents" | "method" | "colophon" | "back" }
  | { kind: "shop-photo" | "shop-text"; shop: number };

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Cuts the guide body at its headings. A section whose heading starts with a shop's name is that
 * shop's block; every other section goes to the letter. A "Bekijk X" link line is dropped: the
 * magazine has its own shop sticker.
 */
export function splitGuideBody(md: string, shopNames: string[]): { letter: string[]; perShop: string[][] } {
  const letter: string[] = [];
  const perShop: string[][] = shopNames.map(() => []);
  let target: string[] = letter;
  const names = shopNames.map(norm);
  for (const block of parseGuideMarkdown(md)) {
    const text = plainText([block]).trim();
    if (block.kind === "heading") {
      const h = norm(text);
      // Longest name first, so "Loods 24 Meubels" is not taken for "Loods 24".
      const hit = names.map((n, i) => ({ n, i })).filter(({ n }) => n && h.startsWith(n)).sort((a, b) => b.n.length - a.n.length)[0];
      target = hit ? perShop[hit.i] : letter;
      continue;
    }
    if (isLinkOnly(block)) continue;
    if (text) target.push(text);
  }
  return { letter, perShop };
}

const isLinkOnly = (b: Block) => b.inlines.length > 0 && b.inlines.every((i) => i.kind === "link" || !i.text.trim());

export function buildMagazine(
  guide: Pick<PublicGuide, "slug" | "iso_week" | "iso_year" | "title_nl" | "intro_nl" | "body_md">,
  shops: PublicShop[],
  categories: Pick<Category, "id" | "name_nl">[],
  publisher: string,
): MagazineData {
  const { letter, perShop } = splitGuideBody(guide.body_md ?? "", shops.map((s) => s.name));
  return {
    slug: guide.slug,
    week: guide.iso_week,
    year: guide.iso_year,
    title: guide.title_nl ?? `Webshopgids week ${guide.iso_week}`,
    intro: guide.intro_nl,
    letter,
    publisher,
    shops: shops.map((s, i) => {
      const score = scoreDisplay(s);
      const since = onlineSince(s.domain_first_seen);
      const products = productCountText(s.product_count_est);
      const facts: [string, string][] = [];
      if (since) facts.push(["Online sinds", since]);
      if (products) facts.push(["Producten", products]);
      facts.push(["Keurmerk", keurmerkText(s)]);
      if (s.store_city) facts.push(["Plaats", s.store_city]);
      const own = perShop[i];
      return {
        slug: s.slug,
        name: s.name,
        domain: s.domain,
        category: categories.find((c) => c.id === s.category_id)?.name_nl ?? null,
        city: s.store_city,
        score: score.kind === "number" ? score.value : null,
        scoreText: score.kind === "label" ? score.text : score.kind === "pending" ? "In beoordeling" : null,
        facts,
        paragraphs: own.length ? own : s.description_nl ? [s.description_nl] : [],
        photoUrl: shopPhotoUrl(s),
      };
    }),
  };
}

/** Cover, letter, contents, a spread per shop, method, colophon, back cover. Always an even count: two pages per leaf. */
export function magazinePages(data: Pick<MagazineData, "shops">): MagazinePage[] {
  return [
    { kind: "cover" },
    { kind: "letter" },
    { kind: "contents" },
    ...data.shops.flatMap((_, shop): MagazinePage[] => [{ kind: "shop-photo", shop }, { kind: "shop-text", shop }]),
    { kind: "method" },
    { kind: "colophon" },
    { kind: "back" },
  ];
}

export function pageTitle(data: MagazineData, page: MagazinePage): string {
  switch (page.kind) {
    case "cover": return "Cover";
    case "letter": return "Van de redactie";
    case "contents": return "In dit nummer";
    case "method": return "Zo beoordelen we";
    case "colophon": return "Colofon";
    case "back": return "Achterkant";
    default: return data.shops[page.shop].name;
  }
}

/** One label per spread, for the page-edge navigation: cover, letter, each shop, method, back cover. */
export function spreadLabels(data: MagazineData): string[] {
  return ["Cover", "Redactie", ...data.shops.map((s) => s.name), "Uitleg", "Achterkant"];
}

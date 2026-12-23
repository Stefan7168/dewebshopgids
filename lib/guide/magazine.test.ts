import { describe, expect, it } from "vitest";
import { buildMagazine, magazinePages, spreadLabels, splitGuideBody } from "./magazine";
import type { PublicShop } from "../shops/present";

const body = `## Waarom deze twee

Elk stuk is uniek.

## De Machinekamer, Zaandam

Vintage designmeubels met **drie** showrooms.

[Bekijk De Machinekamer](/webshop/de-machinekamer)

## Loods 24 Meubels

Opgeknapte fabrieksmeubels.

## Tot slot

Volgende week weer vijf.`;

const shop = (over: Partial<PublicShop>): PublicShop => ({
  id: "1", slug: "s", name: "S", domain: "s.nl", category_id: "c1", platform: null, product_count_est: 140,
  domain_first_seen: "2015-03-01", keurmerk: [], keurmerk_status: "none", affiliate_available: false, price_level: null,
  has_physical_store: null, store_city: "Zaandam", ships_from_country: null, score: 91, score_version: "v2", score_label: null,
  description_nl: "Eigen omschrijving.", verified_badge_until: null, updated_at: "2026-12-01", status: "published", ...over,
});

describe("splitGuideBody", () => {
  it("gives each shop its own block and the rest to the letter", () => {
    const { letter, perShop } = splitGuideBody(body, ["De Machinekamer", "Loods 24 Meubels"]);
    expect(perShop).toEqual([["Vintage designmeubels met drie showrooms."], ["Opgeknapte fabrieksmeubels."]]);
    expect(letter).toEqual(["Elk stuk is uniek.", "Volgende week weer vijf."]);
  });
  it("matches the longest shop name when one name starts with another", () => {
    const { perShop } = splitGuideBody(body, ["Loods 24", "Loods 24 Meubels"]);
    expect(perShop).toEqual([[], ["Opgeknapte fabrieksmeubels."]]);
  });
  it("puts everything in the letter when no heading names a shop", () => {
    expect(splitGuideBody("Alleen tekst.", ["Brandzaak"])).toEqual({ letter: ["Alleen tekst."], perShop: [[]] });
  });
});

describe("buildMagazine", () => {
  const guide = { slug: "2026-week-52", iso_week: 52, iso_year: 2026, title_nl: "Twee winkels", intro_nl: "Intro.", body_md: body };
  const shops = [shop({ name: "De Machinekamer", slug: "de-machinekamer" }), shop({ id: "2", name: "Brandzaak", slug: "brandzaak", score: null, score_label: "Curator", store_city: null, domain_first_seen: null, product_count_est: null })];
  const data = buildMagazine(guide, shops, [{ id: "c1", name_nl: "Meubels" }], "De Webshopgids");

  it("uses the guide text for a shop, and the shop's own description when the guide has none", () => {
    expect(data.shops[0].paragraphs).toEqual(["Vintage designmeubels met drie showrooms."]);
    expect(data.shops[1].paragraphs).toEqual(["Eigen omschrijving."]);
  });
  it("shows only the facts we have, and a label instead of a number where the score is a label", () => {
    expect(data.shops[0]).toMatchObject({ score: 91, scoreText: null, category: "Meubels", photoUrl: null });
    expect(data.shops[0].facts.map(([k]) => k)).toEqual(["Online sinds", "Producten", "Keurmerk", "Plaats"]);
    expect(data.shops[1]).toMatchObject({ score: null, scoreText: "Curator" });
    expect(data.shops[1].facts).toEqual([["Keurmerk", "Geen keurmerk gevonden"]]);
  });
  it("lays out an even number of pages with one spread per shop", () => {
    const pages = magazinePages(data);
    expect(pages).toHaveLength(10);
    expect(pages.map((p) => p.kind)).toEqual(["cover", "letter", "contents", "shop-photo", "shop-text", "shop-photo", "shop-text", "method", "colophon", "back"]);
    expect(spreadLabels(data)).toHaveLength(pages.length / 2 + 1);
  });
});

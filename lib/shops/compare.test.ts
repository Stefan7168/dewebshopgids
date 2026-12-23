import { describe, expect, it } from "vitest";
import { MARKETPLACE_LABEL } from "@/lib/scoring/weights";
import { compareCandidates, compareFacts, compareHref, compareSlug, scoreText } from "./compare";
import type { Category, PublicShop } from "./present";

const cat = (id: string, slug: string, parent_id: string | null = null): Category => ({ id, slug, name_nl: slug, parent_id, intro_nl: null, seo_title: null, sort_order: 0 });
const categories = [cat("w", "wonen"), cat("m", "meubels", "w"), cat("l", "verlichting", "w"), cat("t", "tuin-buiten")];

const shop = (over: Partial<PublicShop>): PublicShop => ({
  id: "1", slug: "a", name: "A", domain: "a.example", category_id: "m", platform: null, product_count_est: null, domain_first_seen: null,
  keurmerk: [], keurmerk_status: "none", affiliate_available: false, price_level: null, has_physical_store: null, store_city: null,
  ships_from_country: null, score: 80, score_version: "v1", score_label: null, description_nl: null, verified_badge_until: null,
  updated_at: "2026-12-01", status: "published", ...over,
});

describe("compareSlug", () => {
  it("accepts plain slugs only", () => {
    expect(compareSlug("houtatelier-noord")).toBe("houtatelier-noord");
    expect(compareSlug(["x", "y"])).toBe("x");
    expect(compareSlug("Bad Slug")).toBeNull();
    expect(compareSlug("../x")).toBeNull();
    expect(compareSlug(undefined)).toBeNull();
    expect(compareSlug("a".repeat(81))).toBeNull();
  });
});

describe("compareCandidates", () => {
  const shops = [
    shop({ id: "1", name: "Zaag", category_id: "m" }),
    shop({ id: "2", name: "Lamp", category_id: "l" }),
    shop({ id: "3", name: "Tuin", category_id: "t" }),
    shop({ id: "4", name: "Eik", category_id: "m" }),
  ];
  it("keeps the same main category, drops the shop itself, sorts by name", () => {
    expect(compareCandidates(shops[0], shops, categories).map((s) => s.name)).toEqual(["Eik", "Lamp"]);
  });
  it("lists every shop by name when no first shop is chosen", () => {
    expect(compareCandidates(null, shops, categories).map((s) => s.name)).toEqual(["Eik", "Lamp", "Tuin", "Zaag"]);
  });
});

describe("compareFacts and scoreText", () => {
  it("fills unknown facts and shows labels instead of numbers", () => {
    const facts = Object.fromEntries(compareFacts(shop({ has_physical_store: true, store_city: "Utrecht", domain_first_seen: "2012-05-01" }), categories));
    expect(facts["Fysieke winkel"]).toBe("Ja, in Utrecht");
    expect(facts["Online sinds"]).toBe("2012");
    expect(facts["Prijsniveau"]).toBe("Onbekend");
    expect(facts["Categorie"]).toBe("meubels");
    expect(scoreText({ score: 12, score_label: MARKETPLACE_LABEL, status: "published" })).toBe(MARKETPLACE_LABEL);
    expect(scoreText({ score: 35, score_label: "audit_required", status: "published" })).toBe("In beoordeling");
    expect(compareHref("a", "b")).toBe("/vergelijk?a=a&b=b");
  });
});

import { describe, expect, it } from "vitest";
import { parseAnswer, ParseError } from "./parse";
import type { CrawlPage } from "./prompt";

const pages: CrawlPage[] = [
  { url: "https://atelier.example/", pageType: "home", text: "Alle meubels maken wij zelf in onze werkplaats in Utrecht van massief eiken." },
  { url: "https://atelier.example/over-ons", pageType: "about", text: "Wij verkopen alleen eigen ontwerpen onder ons eigen merk. Handgemaakt in Nederland." },
];

const no = { value: false, quote: null, page: null };

function answer(over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    own_production: { value: true, quote: "Alle meubels maken wij zelf in onze werkplaats", page: "P1" },
    brand_owner: { value: true, quote: "alleen eigen ontwerpen onder ons eigen merk", page: "P2" },
    has_named_owner: no,
    has_address: no,
    marketplace_pattern: no,
    dropship_indicators: no,
    focus: { value: "single_niche", quote: "Alle meubels maken wij zelf", page: "P1" },
    origin_claims: [{ claim: "handmade", quote: "Handgemaakt in Nederland", page: "P2" }],
    price_level: 3,
    ships_from_country: "NL",
    store_city: "Utrecht",
    has_physical_store: true,
    description_nl: "Meubelmaker met eigen werkplaats.",
    instructions_in_data: false,
    ...over,
  });
}

describe("parseAnswer", () => {
  it("counts true signals only with a quote found on the named page", () => {
    const r = parseAnswer(answer(), pages);
    expect(r.signals).toMatchObject({ own_production: true, brand_owner: true, has_address: false, focus: "single_niche" });
    expect(r.signals.origin_claims).toEqual(["handmade"]);
    const own = r.rows.find((x) => x.signalKey === "own_production")!;
    expect(own).toMatchObject({ quoteVerified: true, evidenceUrl: "https://atelier.example/" });
    expect(r.profile).toEqual({ priceLevel: 3, hasPhysicalStore: true, storeCity: "Utrecht", shipsFromCountry: "NL", descriptionNl: "Meubelmaker met eigen werkplaats." });
  });

  it("turns an invented quote, a wrong page or a missing page into unknown, never true", () => {
    const r = parseAnswer(
      answer({
        own_production: { value: true, quote: "Wij hebben honderd jaar ervaring in ambacht", page: "P1" },
        brand_owner: { value: true, quote: "alleen eigen ontwerpen onder ons eigen merk", page: "P1" },
        focus: { value: "single_niche", quote: "Alle meubels maken wij zelf", page: "P5" },
        origin_claims: [{ claim: "made_in_nl", quote: "Gemaakt in Nederland door ons team", page: "P2" }],
      }),
      pages,
    );
    expect(r.signals.own_production).toBeNull();
    expect(r.signals.brand_owner).toBeNull();
    expect(r.signals.focus).toBeNull();
    expect(r.signals.origin_claims).toEqual([]);
    for (const row of r.rows.filter((x) => x.valueBool === true)) {
      expect(row.quoteVerified).toBe(false);
      expect(row.evidenceQuote).toBeNull();
    }
  });

  it("drops origin claims outside the allowed list", () => {
    const r = parseAnswer(answer({ origin_claims: [{ claim: "eco_friendly", quote: "Handgemaakt in Nederland", page: "P2" }] }), pages);
    expect(r.signals.origin_claims).toEqual([]);
    expect(r.rows.some((x) => x.signalKey.startsWith("origin_"))).toBe(false);
  });

  it("rejects answers that are not JSON or miss a required signal", () => {
    expect(() => parseAnswer("not json", pages)).toThrow(ParseError);
    expect(() => parseAnswer("[]", pages)).toThrow(ParseError);
    expect(() => parseAnswer(answer({ brand_owner: undefined }), pages)).toThrow(/brand_owner missing/);
    expect(() => parseAnswer(answer({ focus: { value: "huge", quote: null, page: null } }), pages)).toThrow(/focus missing/);
    expect(() => parseAnswer(answer({ origin_claims: null }), pages)).toThrow(/origin_claims missing/);
  });

  it("keeps forbidden words, personal names and bad profile values out of the profile", () => {
    for (const d of ["De beste review van meubels", "Geen onbetrouwbaar gedoe", "Hoi, ik ben Anna en ik maak meubels", "x".repeat(401), "  "]) {
      expect(parseAnswer(answer({ description_nl: d }), pages).profile.descriptionNl).toBeNull();
    }
    const p = parseAnswer(answer({ price_level: 5, ships_from_country: "nl", store_city: "x".repeat(61), has_physical_store: "ja" }), pages).profile;
    expect(p).toMatchObject({ priceLevel: null, shipsFromCountry: null, storeCity: null, hasPhysicalStore: null });
  });

  it("reports instructions found in the scraped text", () => {
    expect(parseAnswer(answer({ instructions_in_data: true }), pages).instructionsInData).toBe(true);
    expect(parseAnswer(answer({ instructions_in_data: "yes" }), pages).instructionsInData).toBe(false);
  });
});

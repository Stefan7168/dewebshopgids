import { describe, expect, it } from "vitest";
import { earnedQuoteCount, pickToMark } from "./index-mark";

const sig = (signal_key: string, quote: string) => ({ signal_key, value_bool: true, evidence_quote: quote, evidence_url: null, quote_verified: true });

describe("index gate in the publish job", () => {
  it("counts only quotes behind earned points", () => {
    const signals = [sig("own_production", "Wij maken alles zelf."), sig("origin_handmade", "Met de hand gemaakt."), sig("marketplace_pattern", "Ook op bol.")];
    expect(earnedQuoteCount({ maker: 20, origin: 5 }, signals)).toBe(2);
    expect(earnedQuoteCount({ maker: 20, origin: 0 }, signals)).toBe(1);
    expect(earnedQuoteCount(null, signals)).toBe(0);
  });

  it("marks shops with enough quotes, most evidence first, then oldest published, up to the room", () => {
    const d = (s: string) => new Date(s);
    const rows = [
      { id: "a", quotes: 2, first_published_at: d("2027-01-03") },
      { id: "b", quotes: 4, first_published_at: d("2027-01-05") },
      { id: "c", quotes: 1, first_published_at: d("2027-01-01") },
      { id: "d", quotes: 2, first_published_at: d("2027-01-02") },
      { id: "e", quotes: 2, first_published_at: null },
    ];
    expect(pickToMark(rows, 3).map((r) => r.id)).toEqual(["b", "d", "a"]);
    expect(pickToMark(rows, 10).map((r) => r.id)).toEqual(["b", "d", "a", "e"]);
    expect(pickToMark(rows, 0)).toEqual([]);
  });
});

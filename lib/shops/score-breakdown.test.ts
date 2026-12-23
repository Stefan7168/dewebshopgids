import { describe, expect, it } from "vitest";
import { KEURMERK_FLOOR, MAX_POINTS } from "@/lib/scoring/weights";
import { scoreBreakdown, SUB_SCORE_HELP } from "./score-breakdown";

const q = (quote: string) => ({ quote, url: null });

describe("scoreBreakdown", () => {
  it("lists all five parts in a fixed order, with null for parts without shown points", () => {
    const b = scoreBreakdown(70, [
      { key: "scale", points: 20, max: 20, evidence: [] },
      { key: "maker", points: 30, max: 30, evidence: [q("Wij maken alles zelf")] },
      { key: "focus", points: 20, max: 20, evidence: [q("Alleen tafels")] },
    ], false);
    expect(b.rows.map((r) => r.key)).toEqual(["maker", "focus", "identity", "scale", "origin"]);
    expect(b.rows.map((r) => r.points)).toEqual([30, 20, null, 20, null]);
    expect(b.rows.map((r) => r.max)).toEqual([MAX_POINTS.maker, MAX_POINTS.focus, MAX_POINTS.identity, MAX_POINTS.scale, MAX_POINTS.origin]);
    expect(b.rows[0].evidence).toEqual([q("Wij maken alles zelf")]);
    expect(b.shownSum).toBe(70);
    expect(b.note).toBeNull();
  });

  it("names the keurmerk floor when it explains the gap", () => {
    const b = scoreBreakdown(KEURMERK_FLOOR, [{ key: "scale", points: 10, max: 20, evidence: [] }], true);
    expect(b.note).toBe("keurmerk_floor");
  });

  it("gives only a neutral note for any other gap, so internal caps stay unnamed", () => {
    expect(scoreBreakdown(30, [{ key: "maker", points: 30, max: 30, evidence: [q("x")] }, { key: "scale", points: 20, max: 20, evidence: [] }], false).note).toBe("other");
    expect(scoreBreakdown(KEURMERK_FLOOR, [{ key: "scale", points: 10, max: 20, evidence: [] }], false).note).toBe("other");
  });

  it("explains every part from the live weights", () => {
    for (const text of Object.values(SUB_SCORE_HELP)) expect(text).toMatch(/\d/);
    expect(SUB_SCORE_HELP.scale).toContain("300");
  });
});

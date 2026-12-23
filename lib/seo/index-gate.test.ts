import { describe, expect, it } from "vitest";
import { categoryStageOk, guideIndexable, keurmerkStageOk, besteStageOk, NOINDEX, robotsFor, shopIndexable, shopsToMark, staticIndexable, toStage } from "./index-gate";

const shop = { status: "published", score: 72, score_label: null, indexable_since: "2027-01-05T03:00:00Z" };

describe("index gate", () => {
  it("reads anything unknown as stage 0", () => {
    for (const v of [undefined, null, "", "x", 5, -1, 2.5]) expect(toStage(v)).toBe(0);
    expect(toStage("3")).toBe(3);
  });

  it("keeps everything noindex at stage 0", () => {
    expect(staticIndexable(0)).toBe(false);
    expect(shopIndexable(0, shop)).toBe(false);
    expect(categoryStageOk(0, "wonen")).toBe(false);
    expect(keurmerkStageOk(0) || besteStageOk(0)).toBe(false);
    expect(guideIndexable(0, { status: "sent", index_approved_at: "2027-01-01" })).toBe(false);
    expect(robotsFor(false)).toEqual(NOINDEX);
    expect(robotsFor(true)).toBeUndefined();
  });

  it("indexes a shop page only when published, numbered and marked", () => {
    expect(shopIndexable(1, shop)).toBe(true);
    expect(shopIndexable(1, { ...shop, indexable_since: null })).toBe(false);
    expect(shopIndexable(1, { ...shop, indexable_since: undefined })).toBe(false); // before migration 0028
    expect(shopIndexable(1, { ...shop, status: "disputed" })).toBe(false);
    expect(shopIndexable(1, { ...shop, score: null })).toBe(false);
    expect(shopIndexable(1, { ...shop, score_label: "audit_required" })).toBe(false);
  });

  it("opens page types in the plan's order", () => {
    expect(categoryStageOk(1, "wonen")).toBe(true);
    expect(categoryStageOk(1, "tuin-buiten")).toBe(false);
    expect(categoryStageOk(2, "tuin-buiten")).toBe(true);
    expect([keurmerkStageOk(1), keurmerkStageOk(2)]).toEqual([false, true]);
    expect([besteStageOk(2), besteStageOk(3)]).toEqual([false, true]);
  });

  it("indexes a gids issue only after approval, never a fallback", () => {
    expect(guideIndexable(3, { status: "sent", index_approved_at: null })).toBe(false);
    expect(guideIndexable(3, { status: "sent", index_approved_at: "2027-03-01" })).toBe(true);
    expect(guideIndexable(3, { status: "fallback", index_approved_at: "2027-03-01" })).toBe(false);
    expect(guideIndexable(2, { status: "sent", index_approved_at: "2027-03-01" })).toBe(false);
  });

  it("caps new shop pages per week and per stage", () => {
    expect(shopsToMark(0, null, 0, 0)).toBe(0);
    expect(shopsToMark(1, null, 0, 0)).toBe(50);
    expect(shopsToMark(1, null, 10, 45)).toBe(5); // stage 1 total is 50
    expect(shopsToMark(2, null, 20, 200)).toBe(5);
    expect(shopsToMark(3, 0, 0, 0)).toBe(0); // hold: weekly cap set to 0
    expect(shopsToMark(4, null, 500, 5000)).toBe(Infinity);
  });
});

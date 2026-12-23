import { describe, expect, it } from "vitest";
import { wordCount } from "./faq";

describe("FAQ text", () => {
  it("counts words across paragraphs", () => {
    expect(wordCount(["een twee", " drie  "])).toBe(3);
  });
});

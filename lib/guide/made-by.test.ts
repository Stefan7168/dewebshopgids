import { describe, expect, it } from "vitest";
import { guideMadeBy } from "./made-by";

describe("guideMadeBy", () => {
  it("claims a human read only when one did", () => {
    expect(guideMadeBy({ status: "published" })).not.toMatch(/mens/);
    expect(guideMadeBy({ status: "sent" })).toMatch(/las een mens/);
    expect(guideMadeBy({ status: "published", index_approved_at: "2027-01-07" })).toMatch(/las een mens/);
  });
  it("says a fallback page is generated", () => {
    expect(guideMadeBy({ status: "fallback" })).toMatch(/automatisch/);
  });
});

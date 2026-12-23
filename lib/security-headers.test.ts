import { describe, expect, it } from "vitest";
import nextConfig, { BADGE_CSP } from "../next.config";

describe("security headers", () => {
  it("refuse framing on every page and keep the strict badge policy last", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*")!;
    const keys = all.headers.map((h) => h.key);
    expect(keys).toEqual(expect.arrayContaining(["X-Content-Type-Options", "X-Frame-Options", "Content-Security-Policy"]));
    expect(all.headers.find((h) => h.key === "Content-Security-Policy")!.value).toContain("frame-ancestors 'none'");
    // Next.js lets the last matching rule win, so the badge rule must come after the general one.
    const badge = rules.findIndex((r) => r.source === "/badge/:path*");
    expect(badge).toBeGreaterThan(rules.indexOf(all));
    expect(rules[badge].headers).toEqual([{ key: "Content-Security-Policy", value: BADGE_CSP }]);
    expect(BADGE_CSP).toContain("default-src 'none'");
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});

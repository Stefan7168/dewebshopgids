import { describe, expect, it } from "vitest";
import { canonicalRedirect } from "./canonical-host";

const on = { CANONICAL_HOST_REDIRECT: "1", VERCEL_ENV: "production" };

describe("canonicalRedirect", () => {
  it("is off until the switch is set, and never on previews", () => {
    expect(canonicalRedirect("dewebshopgids.vercel.app", "/over", {})).toBeNull();
    expect(canonicalRedirect("dewebshopgids.vercel.app", "/over", { ...on, VERCEL_ENV: "preview" })).toBeNull();
  });

  it("sends other hosts to the same path on the domain", () => {
    expect(canonicalRedirect("dewebshopgids.vercel.app", "/webshop/wolwerk?x=1", on)).toBe("https://dewebshopgids.nl/webshop/wolwerk?x=1");
    expect(canonicalRedirect("www.dewebshopgids.nl", "/", on)).toBe("https://dewebshopgids.nl/");
  });

  it("leaves the domain itself and local hosts alone", () => {
    expect(canonicalRedirect("dewebshopgids.nl", "/", on)).toBeNull();
    expect(canonicalRedirect("DEWEBSHOPGIDS.NL:443", "/", on)).toBeNull();
    expect(canonicalRedirect("localhost:3000", "/", on)).toBeNull();
    expect(canonicalRedirect(null, "/", on)).toBeNull();
  });
});

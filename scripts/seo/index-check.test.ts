import { describe, expect, it } from "vitest";
import { headFacts, internalPaths, offSitemapProblems, sitemapPageProblems, sitemapUrls } from "./index-check-rules";

const page = (head: string, body = "") => `<html><head>${head}</head><body>${body}</body></html>`;
const good = page('<title>Wolwerk | De Webshopgids</title><meta name="description" content="Wol."/><link rel="canonical" href="https://dewebshopgids.nl/webshop/wolwerk"/>');

describe("index check rules", () => {
  it("accepts a complete sitemap page", () => {
    expect(sitemapPageProblems("https://dewebshopgids.nl/webshop/wolwerk", 200, headFacts(good))).toEqual([]);
  });

  it("treats the root with and without a slash as the same canonical", () => {
    const home = page('<title>Home</title><meta name="description" content="x"/><link rel="canonical" href="https://dewebshopgids.nl"/>');
    expect(sitemapPageProblems("https://dewebshopgids.nl/", 200, headFacts(home))).toEqual([]);
  });

  it("flags tags streamed into the body and a wrong canonical", () => {
    const streamed = page("", '<title>X</title><meta name="description" content="x"/>');
    expect(sitemapPageProblems("https://dewebshopgids.nl/", 200, headFacts(streamed))).toEqual([
      "no <title> in <head>",
      "no meta description in <head>",
      "canonical is missing",
    ]);
  });

  it("flags a noindex page in the sitemap", () => {
    const f = headFacts(good.replace("</head>", '<meta name="robots" content="noindex, follow"/></head>'));
    expect(sitemapPageProblems("https://dewebshopgids.nl/webshop/wolwerk", 200, f)).toContain("noindex, but listed in the sitemap");
  });

  it("requires noindex in <head> for pages outside the sitemap", () => {
    expect(offSitemapProblems(200, headFacts(good))).toEqual(["indexable, but not in the sitemap"]);
    expect(offSitemapProblems(200, headFacts(page("", '<meta name="robots" content="noindex"/>')))).toEqual(["noindex only in <body>"]);
    expect(offSitemapProblems(200, headFacts(page('<meta name="robots" content="noindex, follow"/>')))).toEqual([]);
    expect(offSitemapProblems(404, headFacts(good))).toEqual([]);
  });

  it("reads the sitemap and internal links", () => {
    expect(sitemapUrls("<urlset><url><loc>https://dewebshopgids.nl/</loc></url><url><loc>https://dewebshopgids.nl/a?b=1&amp;c=2</loc></url></urlset>")).toEqual([
      "https://dewebshopgids.nl/",
      "https://dewebshopgids.nl/a?b=1&c=2",
    ]);
    expect(internalPaths('<a href="/over">x</a><a href="/go/wolwerk">y</a><a href="/_next/static/a.js">z</a><a href="https://x.nl/">e</a><a href="/over">x</a>')).toEqual(["/over"]);
  });
});

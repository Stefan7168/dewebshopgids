// Read-only check of what Google would see, for launch day and every index stage change
// (indexing plan 2026-12-23). Fetches robots.txt, the sitemap, every sitemap page and the pages
// linked from them, with a Googlebot user agent, and reports:
// - sitemap pages without title, description or a self canonical in <head>, or with noindex;
// - pages outside the sitemap that are indexable (no noindex in <head>).
// Changes nothing. Our own site only; one request at a time.
//   npx tsx scripts/seo/index-check.ts https://dewebshopgids.nl
//   INDEX_CHECK_AUTH=user:password npx tsx scripts/seo/index-check.ts https://dewebshopgids.vercel.app
import { headFacts, internalPaths, offSitemapProblems, sitemapPageProblems, sitemapUrls } from "./index-check-rules";

const UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const MAX_PAGES = 600;

async function main() {
  const base = (process.argv[2] ?? "").replace(/\/$/, "");
  if (!/^https?:\/\//.test(base)) throw new Error("usage: index-check.ts <base url>");
  const auth = process.env.INDEX_CHECK_AUTH;
  const headers: Record<string, string> = { "user-agent": UA, ...(auth ? { authorization: `Basic ${Buffer.from(auth).toString("base64")}` } : {}) };
  const get = async (path: string) => {
    const r = await fetch(base + path, { headers, redirect: "manual" });
    const html = !!r.headers.get("content-type")?.includes("html");
    return { status: r.status, html, text: html || path.endsWith(".xml") || path.endsWith(".txt") ? await r.text() : "" };
  };

  const problems: string[] = [];
  const robots = await get("/robots.txt");
  if (robots.status !== 200) problems.push(`/robots.txt: status ${robots.status}`);
  if (!/Sitemap:/i.test(robots.text)) problems.push("/robots.txt: no Sitemap line");

  const sm = await get("/sitemap.xml");
  if (sm.status !== 200) problems.push(`/sitemap.xml: status ${sm.status}`);
  const listed = sitemapUrls(sm.text);
  // The sitemap holds the canonical domain; check the same paths on the host we were given.
  const pathOf = (u: string) => new URL(u).pathname + new URL(u).search;
  const listedPaths = new Set(listed.map(pathOf));

  const queue = ["/", ...listedPaths];
  const seen = new Set<string>();
  let indexable = 0;
  while (queue.length && seen.size < MAX_PAGES) {
    const path = queue.shift()!;
    if (seen.has(path)) continue;
    seen.add(path);
    const page = await get(path);
    if (page.status === 401) {
      problems.push(`${path}: 401, Basic Auth still on (set INDEX_CHECK_AUTH to test anyway)`);
      continue;
    }
    if (page.status === 200 && !page.html) continue; // icons, images, feeds: no robots meta to check
    const f = headFacts(page.text);
    const url = listed.find((u) => pathOf(u) === path);
    const found = url ? sitemapPageProblems(url, page.status, f) : offSitemapProblems(page.status, f);
    for (const p of found) problems.push(`${path}: ${p}`);
    if (page.status === 200 && !f.noindex) indexable++;
    // Follow links one step out from listed pages (and from the home page), not the whole filter space.
    if (page.status === 200 && (url || path === "/")) for (const p of internalPaths(page.text)) if (!seen.has(p)) queue.push(p);
  }

  console.log(`sitemap: ${listed.length} URLs; checked ${seen.size} pages; ${indexable} indexable`);
  console.log(problems.length ? problems.join("\n") : "no problems");
  process.exitCode = problems.length ? 1 : 0;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 2;
});

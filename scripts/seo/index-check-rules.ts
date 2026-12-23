// Pure checks for scripts/seo/index-check.ts (indexing plan 2026-12-23, "launch-day technical checks").
// Raw HTML as Googlebot receives it: the tags must be in <head>, not streamed into <body>.

export type HeadFacts = { title: boolean; description: boolean; canonical: string | null; noindex: boolean; noindexInBody: boolean };

const attr = (tag: string, name: string) => tag.match(new RegExp(`${name}="([^"]*)"`, "i"))?.[1] ?? null;

export function headFacts(html: string): HeadFacts {
  const end = html.search(/<\/head>/i);
  const head = end < 0 ? html : html.slice(0, end);
  const body = end < 0 ? "" : html.slice(end);
  const metas = (part: string) => [...part.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const robotsNoindex = (part: string) => metas(part).some((t) => /name="robots"/i.test(t) && /noindex/i.test(attr(t, "content") ?? ""));
  const link = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => /rel="canonical"/i.test(t));
  return {
    title: /<title>[^<]+<\/title>/i.test(head),
    description: metas(head).some((t) => /name="description"/i.test(t) && !!attr(t, "content")),
    canonical: link ? attr(link, "href") : null,
    noindex: robotsNoindex(head),
    noindexInBody: robotsNoindex(body),
  };
}

/** "https://x.nl" and "https://x.nl/" are the same page. */
function sameUrl(a: string | null, b: string): boolean {
  try {
    return !!a && new URL(a).href === new URL(b).href;
  } catch {
    return false;
  }
}

/** Problems for a page the sitemap offers to Google. */
export function sitemapPageProblems(url: string, status: number, f: HeadFacts): string[] {
  const out: string[] = [];
  if (status !== 200) out.push(`status ${status}`);
  if (!f.title) out.push("no <title> in <head>");
  if (!f.description) out.push("no meta description in <head>");
  if (!sameUrl(f.canonical, url)) out.push(`canonical is ${f.canonical ?? "missing"}`);
  if (f.noindex || f.noindexInBody) out.push("noindex, but listed in the sitemap");
  return out;
}

/** Problems for a page that is not in the sitemap: it must say noindex in <head>, or not be a 200 page. */
export function offSitemapProblems(status: number, f: HeadFacts): string[] {
  if (status !== 200) return [];
  if (f.noindex) return [];
  return [f.noindexInBody ? "noindex only in <body>" : "indexable, but not in the sitemap"];
}

export function sitemapUrls(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim().replace(/&amp;/g, "&"));
}

/** Same-site links in a page, as paths, without /go/ and Next.js assets. */
export function internalPaths(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/href="(\/[^"#]*)"/g)) {
    const p = m[1].replace(/&amp;/g, "&");
    if (!/^\/(_next|go)\//.test(p)) out.add(p);
  }
  return [...out];
}

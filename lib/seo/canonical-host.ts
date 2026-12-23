// One host for Google (indexing plan 2026-12-23): once dewebshopgids.nl is connected, every other
// production host (dewebshopgids.vercel.app, www.) answers with a 301 to the same path there.
// Off until CANONICAL_HOST_REDIRECT=1 is set in Vercel, because before the domain is connected the
// redirect would send every visitor to a site that does not answer yet. Preview deploys never redirect.
import { SITE } from "@/lib/site";

export function canonicalRedirect(
  host: string | null,
  pathAndQuery: string,
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (env.CANONICAL_HOST_REDIRECT !== "1" || env.VERCEL_ENV !== "production" || !host) return null;
  const canonical = new URL(SITE.url);
  const bare = host.toLowerCase().replace(/:\d+$/, "");
  if (bare === canonical.hostname || bare === "localhost" || bare === "127.0.0.1") return null;
  return `${canonical.origin}${pathAndQuery.startsWith("/") ? pathAndQuery : `/${pathAndQuery}`}`;
}

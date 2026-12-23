import type { NextConfig } from "next";

// Crawlers that read only the first HTML and run no JavaScript. Next.js streams metadata
// (title, description, canonical) into the body for other user agents; these get it in
// <head>. Setting this replaces the Next.js default list, so that list is copied here
// (next/dist/shared/lib/router/utils/html-bots.js, Next 16.4) and the AI crawlers are added.
// AI crawlers: https://platform.openai.com/docs/bots, https://support.claude.com/en/articles/8896518,
// https://docs.perplexity.ai/guides/bots
// Googlebot is added too. Next.js leaves it out because it renders JavaScript, but then the
// title, description, canonical and robots noindex arrive late in <body>. Google advises keeping
// canonical and noindex in the original HTML (https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics).
// Cost: Googlebot waits for generateMetadata (cached data) before the first byte.
const NEXT_DEFAULT_BOTS =
  "[\\w-]+-Google|Google-[\\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight";
const SEARCH_BOTS = "Googlebot";
const AI_BOTS =
  "GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-User|Claude-SearchBot|PerplexityBot|Perplexity-User|CCBot|Amazonbot|meta-externalagent|DuckAssistBot|MistralAI-User|cohere-ai|Bytespider";
export const HTML_LIMITED_BOTS = new RegExp(`${NEXT_DEFAULT_BOTS}|${SEARCH_BOTS}|${AI_BOTS}`, "i");

// Baseline security headers for every response. No page is meant to be framed (the badge and
// "Vermeld op" embeds are <img> tags), so framing is refused. No full CSP: inline Next.js scripts
// would need nonces, which turns every prerendered page dynamic. Vercel adds HSTS itself.
export const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];
export const BADGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";

const nextConfig: NextConfig = {
  cacheComponents: true,
  poweredByHeader: false,
  // Owner photo uploads (app/beheer/actions.ts). The browser shrinks photos first; Vercel caps bodies at 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // These headers replace the ones a route handler sets, so the badge SVGs keep their own
      // strict policy here (the later rule wins for the same key).
      { source: "/badge/:path*", headers: [{ key: "Content-Security-Policy", value: BADGE_CSP }] },
    ];
  },
  // Pages for slugs unknown at build serve the shell, then cache the URL-specific render (ISR).
  partialPrefetching: true,
  htmlLimitedBots: HTML_LIMITED_BOTS,
};

export default nextConfig;

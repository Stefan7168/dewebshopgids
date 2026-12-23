// Captures the built site as a Claude Design canvas (`.dc.html` artboards) so the design
// artifact stays 1:1 with the code. Run through `npm run design:mirror` (run.sh), which builds the
// site with the local demo data first. Output: .design-mirror/project/ (gitignored), ready to
// publish with the Artifacts publish_files tool (see scripts/design-mirror/README.md).
//
// Usage: node scripts/design-mirror/capture.mjs [baseUrl]   (default http://localhost:3000)
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

const require = createRequire(import.meta.url);
// Playwright is preinstalled in the Claude cloud containers; locally `npm i -g playwright`.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");

const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const OUT = path.resolve(".design-mirror/project");
// site.css sits next to the artboards; <img> files go in assets/.
const ASSETS = "assets";

// The public pages to mirror. Dynamic routes use one or two demo examples. Add a route here when
// a new public page ships. Admin, /beheer and forms after submit need the real Supabase: not mirrored.
// No /beste list: the demo data has fewer shops per topic than a list needs, so every topic is a 404.
export const ROUTES = [
  ["home", "/", "Home"],
  ["categorie-wonen", "/categorie/wonen", "Categorie: Wonen"],
  ["categorie-meubels", "/categorie/meubels", "Categorie: Meubels"],
  ["webshop-houtatelier-noord", "/webshop/houtatelier-noord", "Webshop: Houtatelier Noord"],
  ["webshop-woonhuis-online", "/webshop/woonhuis-online", "Webshop: Woonhuis Online"],
  ["top-25", "/top-25", "Top 25"],
  ["zoeken", "/zoeken?q=hout", "Zoeken"],
  ["vergelijk", "/vergelijk?a=houtatelier-noord&b=tafelmakerij-de-eik", "Vergelijk twee webshops"],
  ["gids", "/gids", "Gids"],
  ["gids-2026-week-44", "/gids/2026-week-44", "Gids: week 44"],
  ["keurmerk-thuiswinkel-waarborg", "/keurmerk/thuiswinkel-waarborg", "Keurmerk: Thuiswinkel Waarborg"],
  ["keurmerk-webwinkelkeur", "/keurmerk/webwinkelkeur", "Keurmerk: WebwinkelKeur"],
  ["hoe-wij-beoordelen", "/hoe-wij-beoordelen", "Hoe wij beoordelen"],
  ["over", "/over", "Over"],
  ["informatie-voor-webshops", "/informatie-voor-webshops", "Informatie voor webshops"],
  ["informatie-voor-webshops-vragen", "/informatie-voor-webshops/vragen", "Vragen van webshops"],
  ["geverifieerd", "/geverifieerd", "Geverifieerd"],
  ["geverifieerd-controle", "/geverifieerd/controle", "Geverifieerd: controle"],
  ["herbeoordeling", "/herbeoordeling", "Herbeoordeling"],
  ["privacy", "/privacy", "Privacy"],
  ["auth-login", "/auth/login", "Inloggen"],
  ["niet-gevonden", "/webshop/bestaat-niet", "404"],
];

const WIDTHS = [
  { id: "mobiel", name: "Mobiel 390 px", width: 390, suffix: "" },
  { id: "desktop", name: "Desktop 1280 px", width: 1280, suffix: ".desktop" },
];

const fileFor = (key, w) => (key === "home" && w.id === "mobiel" ? "Main.dc.html" : `${key}${w.suffix}.dc.html`);

function gitStamp() {
  try {
    return execSync("git log -1 --format=%h%x20%cs", { encoding: "utf8" }).trim();
  } catch {
    return "onbekende commit";
  }
}

const escAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(path.join(OUT, ASSETS), { recursive: true });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ colorScheme: "light", locale: "nl-NL" });
  const assets = new Map(); // absolute url -> asset file name

  async function fetchAsset(url, ext) {
    if (assets.has(url)) return assets.get(url);
    const res = await ctx.request.get(url);
    if (!res.ok()) throw new Error(`asset ${url}: HTTP ${res.status()}`);
    const body = await res.body();
    const name = `${createHash("sha1").update(url).digest("hex").slice(0, 12)}${ext}`;
    writeFileSync(path.join(OUT, ASSETS, name), body);
    assets.set(url, name);
    return name;
  }

  // Map of site path -> artboard file per width, so links between mirrored pages work in Play.
  const pathToKey = new Map(ROUTES.map(([key, p]) => [p.split("?")[0], key]));

  const boards = {};
  const order = [];
  const cssUrls = new Set();
  let rowY = 0;

  for (const w of WIDTHS) {
    let x = 0;
    const page = await ctx.newPage();
    await page.setViewportSize({ width: w.width, height: 900 });
    for (const [key, route, title] of ROUTES) {
      const res = await page.goto(BASE + route, { waitUntil: "load" });
      if (!res) throw new Error(`no response for ${route}`);
      if (res.status() >= 500) throw new Error(`${route}: HTTP ${res.status()}`);
      await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
      await page.evaluate(() => document.fonts.ready);

      const h1 = await page.locator("h1").first().textContent().catch(() => "");
      if (key !== "niet-gevonden" && /bestaat niet|niet gevonden/i.test(h1 ?? "")) {
        throw new Error(`${route} shows the not-found page; remove it from ROUTES or fix the demo data`);
      }
      const links = Object.fromEntries(
        [...pathToKey].map(([p, k]) => [p, fileFor(k, w)]),
      );
      const snap = await page.evaluate(
        ({ links, base }) => {
          const doc = document;
          const css = [...doc.querySelectorAll("link[rel=stylesheet]")].map((l) => l.href);
          const inlineCss = [...doc.querySelectorAll("head style")].map((s) => s.textContent).join("\n");
          const body = doc.body.cloneNode(true);
          body
            .querySelectorAll("script, noscript, link, template, next-route-announcer, nextjs-portal, iframe")
            .forEach((n) => n.remove());
          body.querySelectorAll('[hidden][id^="S:"]').forEach((n) => n.remove());
          body.querySelectorAll('input[type=hidden][name^="$ACTION"]').forEach((n) => n.remove());
          body.querySelectorAll("form").forEach((f) => {
            f.removeAttribute("action");
            f.removeAttribute("method");
            f.removeAttribute("enctype");
          });
          const images = [];
          body.querySelectorAll("img").forEach((img) => {
            img.removeAttribute("srcset");
            img.removeAttribute("loading");
            img.removeAttribute("decoding");
            if (img.getAttribute("src")) {
              const abs = new URL(img.getAttribute("src"), base).href;
              images.push(abs);
            }
          });
          body.querySelectorAll("a[href]").forEach((a) => {
            const href = a.getAttribute("href");
            if (!href || href.startsWith("#") || /^(mailto|tel):/.test(href)) return;
            const u = new URL(href, base);
            if (u.origin !== new URL(base).origin) return;
            a.setAttribute("href", links[u.pathname] ?? "#");
          });
          const cs = getComputedStyle(doc.body);
          return {
            html: body.innerHTML,
            htmlClass: doc.documentElement.className,
            bodyClass: doc.body.className,
            bodyStyle: `background-color: ${cs.backgroundColor}; color: ${cs.color}; font-family: ${cs.fontFamily}; min-height: 100%`,
            height: Math.ceil(doc.documentElement.scrollHeight),
            css,
            inlineCss,
            images,
          };
        },
        { links, base: BASE },
      );

      snap.css.forEach((u) => cssUrls.add(u));
      if (snap.inlineCss.trim()) cssUrls.add(`inline:${snap.inlineCss}`);
      let html = snap.html;
      for (const img of snap.images) await fetchAsset(img, path.extname(new URL(img).pathname) || ".png");
      // Rewrite every img src to its local asset file.
      html = html.replace(/<img([^>]*?) src="([^"]*)"/g, (m, pre, src) => {
        const abs = new URL(src.replace(/&amp;/g, "&"), BASE).href;
        const name = assets.get(abs);
        return name ? `<img${pre} src="./${ASSETS}/${name}"` : m;
      });
      // `{{` would be read as a template hole by the canvas runtime.
      // React's comment markers are dropped; `{{` would be read as a canvas template hole.
      html = html.replace(/<!--[\s\S]*?-->/g, "").replace(/\{\{/g, "{\u200b{").replace(/\}\}/g, "}\u200b}");

      const file = fileFor(key, w);
      const h = Math.max(200, snap.height);
      writeFileSync(path.join(OUT, file), artboard({ title: `${title} (${w.name})`, w: w.width, h, snap, html }));
      boards[file] = { x, y: rowY, w: w.width, h, title: `${title} · ${w.name}`, page: w.id, is_interactive: true };
      order.push(file);
      x += w.width + 80;
      console.log(`${w.id.padEnd(7)} ${route} -> ${file} (${h}px)`);
    }
    await page.close();
  }

  // One stylesheet for every artboard: the site's CSS with font urls pointing at local copies.
  let css = "";
  for (const u of cssUrls) {
    if (u.startsWith("inline:")) {
      css += u.slice(7) + "\n";
      continue;
    }
    const res = await ctx.request.get(u);
    let text = await res.text();
    const urls = [...text.matchAll(/url\((["']?)([^)"']+)\1\)/g)].map((m) => m[2]).filter((s) => !s.startsWith("data:"));
    for (const raw of new Set(urls)) {
      // Fonts and other url() files are inlined: the canvas resolves url() in this stylesheet
      // against its own root, not against the stylesheet, so a relative file path 404s.
      const res = await ctx.request.get(new URL(raw, u).href);
      if (!res.ok()) throw new Error(`css asset ${raw}: HTTP ${res.status()}`);
      const type = res.headers()["content-type"]?.split(";")[0] ?? "application/octet-stream";
      text = text.split(raw).join(`data:${type};base64,${(await res.body()).toString("base64")}`);
    }
    css += text + "\n";
  }
  writeFileSync(path.join(OUT, "site.css"), css);

  const stamp = gitStamp();
  const canvas = {
    v: 3,
    createdOnFiles: { v: 1, at: new Date().toISOString().replace(/\.\d+Z$/, "Z") },
    title: "De Webshopgids: site mirror",
    launch: { view: "canvas", page: "mobiel" },
    pages: WIDTHS.map((w) => ({ id: w.id, name: w.name })),
    boards,
    order,
    notes: Object.fromEntries(
      WIDTHS.map((w) => [
        `stamp-${w.id}`,
        {
          x: 0,
          y: -300,
          page: w.id,
          text: `Gegenereerd uit commit ${stamp} met demodata. Wijzig de code, niet dit canvas: de volgende sync overschrijft het.`,
          w: 520,
          fill: "orange",
          size: "m",
        },
      ]),
    ),
    designSystems: [],
  };
  writeFileSync(path.join(OUT, "canvas.json"), JSON.stringify(canvas, null, 2));
  await browser.close();

  // The publish list for the Artifacts publish_files tool: every file, with its canvas path.
  const files = ["canvas.json", "site.css", ...order, ...[...assets.values()].map((n) => `${ASSETS}/${n}`)].map((f) => ({
    as: `project/${f}`,
    path: path.join(OUT, f),
  }));
  writeFileSync(path.join(OUT, "..", "publish-files.json"), JSON.stringify(files, null, 1));
  console.log(`\n${order.length} artboards, ${files.length} files in ${OUT} (commit ${stamp})`);
  console.log(`publish list: ${path.join(OUT, "..", "publish-files.json")}`);
}

function artboard({ title, w, h, snap, html }) {
  return `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<title>${title.replace(/</g, "&lt;")}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="./site.css">
</head>
<body>
<x-dc>
<helmet>
<style>
body{margin:0}
</style>
</helmet>
<div class="${escAttr(snap.htmlClass)}" style="width: ${w}px; min-height: ${h}px">
<div class="${escAttr(snap.bodyClass)}" style="${escAttr(snap.bodyStyle)}">
${html}
</div>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
  renderVals() {
    return {};
  }
}
</script>
</body>
</html>
`;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

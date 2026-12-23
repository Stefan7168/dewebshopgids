// Paints one magazine page on a canvas. The canvas becomes a texture in the 3D scene. Every word
// also exists as real HTML on the gids page underneath, which is what search engines and screen
// readers get. Colours follow the site: Delft blue on porcelain.
import { magazinePages, type MagazineData, type MagazineShop } from "@/lib/guide/magazine";

export const PAGE_W = 1024;
export const PAGE_H = 1448;
/** Where the shop sticker sits on a shop text page (fractions of the page). The scene puts a real link over it. */
export const STICKER = { u: 0.76, v: 0.87, r: 0.1 };

const PAPER = "#f7f6f1", INK = "#161d2e", MUTED = "#616878", BLUE = "#24408f", BLUE_DARK = "#182c66", HOLE = "#e6e4dc";
const M = 80;

export type Fonts = { serif: string; sans: string };
type Ctx = CanvasRenderingContext2D;

function wrap(c: Ctx, text: string, x: number, y: number, maxW: number, lh: number, maxY = Infinity): number {
  let line = "";
  for (const w of text.split(" ")) {
    const test = line ? `${line} ${w}` : w;
    if (c.measureText(test).width > maxW && line) {
      if (y + lh > maxY) { c.fillText(`${line}\u2026`, x, y); return y + lh; }
      c.fillText(line, x, y);
      line = w;
      y += lh;
    } else line = test;
  }
  if (line) { c.fillText(line, x, y); y += lh; }
  return y;
}

function placeholder(c: Ctx, f: Fonts, x: number, y: number, w: number, h: number, label: string) {
  c.save();
  c.fillStyle = HOLE;
  c.fillRect(x, y, w, h);
  c.strokeStyle = "rgba(22,29,46,.14)";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(x, y); c.lineTo(x + w, y + h);
  c.moveTo(x + w, y); c.lineTo(x, y + h);
  c.stroke();
  c.setLineDash([14, 10]);
  c.strokeStyle = "rgba(22,29,46,.32)";
  c.strokeRect(x + 12, y + 12, w - 24, h - 24);
  c.setLineDash([]);
  c.font = `600 24px ${f.sans}`;
  const tw = c.measureText(label.toUpperCase()).width + 44;
  c.fillStyle = PAPER;
  c.fillRect(x + w / 2 - tw / 2, y + h / 2 - 26, tw, 52);
  c.fillStyle = MUTED;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(label.toUpperCase(), x + w / 2, y + h / 2 + 2);
  c.restore();
}

/** Draws a photo so it covers the box (centre crop). */
function cover(c: Ctx, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height), sw = w / s, sh = h / s;
  c.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

function folio(c: Ctx, f: Fonts, d: MagazineData, p: number) {
  c.font = `500 22px ${f.sans}`;
  c.fillStyle = MUTED;
  c.textBaseline = "alphabetic";
  const left = p % 2 === 1;
  c.textAlign = left ? "left" : "right";
  c.fillText(left ? `${p + 1}   de webshopgids` : `week ${d.week}   ${p + 1}`, left ? M : PAGE_W - M, PAGE_H - 56);
}

function kicker(c: Ctx, f: Fonts, text: string, y: number, color = BLUE) {
  c.font = `700 24px ${f.sans}`;
  c.fillStyle = color;
  c.textAlign = "left";
  c.fillText(text.toUpperCase().split("").join("\u200a"), M, y);
}

/** The score as a Delft tile: blue frame, inner line, the number. Shops without a number get no stamp. */
function stamp(c: Ctx, f: Fonts, cx: number, cy: number, score: number) {
  c.save();
  c.translate(cx, cy);
  c.rotate(-0.06);
  c.fillStyle = "#fff";
  c.fillRect(-84, -84, 168, 168);
  c.strokeStyle = BLUE;
  c.lineWidth = 7;
  c.strokeRect(-84, -84, 168, 168);
  c.lineWidth = 2;
  c.strokeRect(-70, -70, 140, 140);
  c.fillStyle = BLUE;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = `700 80px ${f.serif}`;
  c.fillText(String(score), 0, -8);
  c.font = `700 14px ${f.sans}`;
  c.fillText("AUTHENTICITEIT", 0, 48);
  c.restore();
}

function sticker(c: Ctx, f: Fonts) {
  const r = STICKER.r * PAGE_W;
  c.save();
  c.translate(STICKER.u * PAGE_W, STICKER.v * PAGE_H);
  c.rotate(0.1);
  c.fillStyle = BLUE;
  c.beginPath();
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2, rr = r * (i % 2 ? 0.93 : 1);
    c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
  c.fillStyle = "#fff";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = `700 28px ${f.sans}`;
  c.fillText("Bekijk", 0, -32);
  c.fillText("de winkel", 0, 2);
  c.font = `700 38px ${f.sans}`;
  c.fillText("\u2192", 0, 42);
  c.restore();
}

// Paper is never flat: a soft shadow runs into the fold and the outer edge is a touch darker.
function gutter(c: Ctx, p: number) {
  const left = p % 2 === 1, x0 = left ? PAGE_W : 0, dir = left ? -1 : 1;
  const g = c.createLinearGradient(x0, 0, x0 + dir * 150, 0);
  g.addColorStop(0, "rgba(20,24,34,.28)");
  g.addColorStop(0.35, "rgba(20,24,34,.07)");
  g.addColorStop(1, "rgba(20,24,34,0)");
  c.fillStyle = g;
  c.fillRect(left ? PAGE_W - 150 : 0, 0, 150, PAGE_H);
}

function paragraphs(c: Ctx, f: Fonts, texts: string[], y: number, size: number, maxY: number): number {
  c.font = `400 ${size}px ${f.serif}`;
  c.fillStyle = INK;
  c.textAlign = "left";
  for (const t of texts) {
    if (y + size * 1.5 > maxY) break;
    y = wrap(c, t, M, y + size * 1.1, PAGE_W - 2 * M, size * 1.5, maxY);
  }
  return y;
}

function shopText(c: Ctx, f: Fonts, s: MagazineShop) {
  kicker(c, f, [s.category, s.city].filter(Boolean).join(" \u00b7 ") || "Webshop", 150);
  c.fillStyle = INK;
  c.font = `600 62px ${f.serif}`;
  let y = wrap(c, s.name, M, 236, PAGE_W - 2 * M - (s.score != null ? 210 : 0), 70);
  if (s.score != null) stamp(c, f, PAGE_W - M - 86, 232, s.score);
  else if (s.scoreText) { c.font = `600 24px ${f.sans}`; c.fillStyle = BLUE; c.fillText(s.scoreText, M, y + 4); y += 40; }
  const factsY = PAGE_H - 170 - s.facts.length * 58;
  paragraphs(c, f, s.paragraphs, Math.max(y, 380), 31, factsY - 90);
  c.strokeStyle = INK;
  c.lineWidth = 3;
  c.beginPath(); c.moveTo(M, factsY - 48); c.lineTo(M + 470, factsY - 48); c.stroke();
  s.facts.forEach(([k, v], i) => {
    c.font = `700 21px ${f.sans}`;
    c.fillStyle = MUTED;
    c.fillText(k.toUpperCase(), M, factsY + i * 58);
    c.font = `500 27px ${f.sans}`;
    c.fillStyle = INK;
    wrap(c, v, M + 200, factsY + i * 58, PAGE_W - 2 * M - 200 - 230, 30, factsY + i * 58 + 1);
  });
  sticker(c, f);
}

/** `photos` holds the loaded owner photos by shop index; a missing one draws the empty placeholder. */
export function drawPage(canvas: HTMLCanvasElement, d: MagazineData, p: number, f: Fonts, scale = 1, photos: (HTMLImageElement | undefined)[] = []) {
  canvas.width = Math.round(PAGE_W * scale);
  canvas.height = Math.round(PAGE_H * scale);
  const c = canvas.getContext("2d")!;
  c.setTransform(scale, 0, 0, scale, 0, 0);
  const pages = magazinePages(d), pg = pages[p];
  c.fillStyle = PAPER;
  c.fillRect(0, 0, PAGE_W, PAGE_H);
  c.textBaseline = "alphabetic";
  c.textAlign = "left";

  if (pg.kind === "cover") {
    c.fillStyle = BLUE;
    c.fillRect(0, 0, PAGE_W, PAGE_H);
    if (photos[0]) cover(c, photos[0], 0, 330, PAGE_W, 740); else placeholder(c, f, 0, 330, PAGE_W, 740, "Coverfoto volgt");
    c.fillStyle = "#fff";
    c.font = `600 150px ${f.serif}`;
    c.fillText("de webshop", M - 6, 170);
    c.fillText("gids", M - 6, 300);
    c.font = `600 26px ${f.sans}`;
    c.textAlign = "right";
    c.fillText(`WEEK ${d.week}`, PAGE_W - M, 250);
    c.fillText(String(d.year), PAGE_W - M, 286);
    c.textAlign = "left";
    c.font = `600 58px ${f.serif}`;
    const y = wrap(c, d.title, M, 1160, PAGE_W - 2 * M, 66, 1300);
    c.font = `500 26px ${f.sans}`;
    c.fillStyle = "rgba(255,255,255,.85)";
    wrap(c, d.shops.map((s) => s.name).join("  \u00b7  "), M, y + 14, PAGE_W - 2 * M, 38, PAGE_H - 60);
    return;
  }
  if (pg.kind === "letter") {
    kicker(c, f, "Van de redactie", 150);
    c.fillStyle = INK;
    c.font = `600 70px ${f.serif}`;
    const y = wrap(c, d.title, M, 246, PAGE_W - 2 * M, 80, 500);
    paragraphs(c, f, [d.intro, ...d.letter].filter((t): t is string => !!t), y, 33, PAGE_H - 140);
  } else if (pg.kind === "contents") {
    kicker(c, f, "In dit nummer", 150);
    // Legal: the explanation of the order stands directly above the list.
    c.fillStyle = "rgba(36,64,143,.08)";
    c.fillRect(M, 190, PAGE_W - 2 * M, 150);
    c.fillStyle = BLUE_DARK;
    c.font = `700 26px ${f.sans}`;
    c.fillText("Hoe is deze volgorde bepaald?", M + 26, 236);
    c.font = `400 24px ${f.sans}`;
    c.fillStyle = INK;
    wrap(c, "De redactie kiest uit nieuwe winkels, stijgers in score en veel bekeken winkels, en bepaalt de volgorde. Geen winkel betaalt voor een plek.", M + 26, 276, PAGE_W - 2 * M - 52, 34);
    const step = Math.min(150, (PAGE_H - 560) / Math.max(1, d.shops.length));
    d.shops.forEach((s, i) => {
      const y = 440 + i * step;
      c.fillStyle = BLUE;
      c.font = `600 64px ${f.serif}`;
      c.fillText(String(4 + i * 2).padStart(2, "0"), M, y + 18);
      c.fillStyle = INK;
      c.font = `600 42px ${f.serif}`;
      c.fillText(s.name, M + 126, y);
      c.font = `400 25px ${f.sans}`;
      c.fillStyle = MUTED;
      c.fillText([s.category, s.city].filter(Boolean).join(" \u00b7 "), M + 126, y + 38);
    });
  } else if (pg.kind === "shop-photo") {
    const s = d.shops[pg.shop], img = photos[pg.shop];
    if (img) cover(c, img, 0, 0, PAGE_W, PAGE_H); else placeholder(c, f, 0, 0, PAGE_W, PAGE_H, "Foto van de winkel volgt");
    const g = c.createLinearGradient(0, PAGE_H - 520, 0, PAGE_H);
    g.addColorStop(0, "rgba(24,44,102,0)");
    g.addColorStop(1, "rgba(24,44,102,.92)");
    c.fillStyle = g;
    c.fillRect(0, PAGE_H - 520, PAGE_W, 520);
    c.fillStyle = "#fff";
    if (s.category) { c.font = `700 24px ${f.sans}`; c.fillText(s.category.toUpperCase(), M, PAGE_H - 250); }
    c.font = `600 100px ${f.serif}`;
    wrap(c, s.name, M - 4, PAGE_H - 150, PAGE_W - 2 * M, 100);
  } else if (pg.kind === "shop-text") {
    shopText(c, f, d.shops[pg.shop]);
  } else if (pg.kind === "method") {
    kicker(c, f, "Zo beoordelen we", 150);
    c.fillStyle = INK;
    c.font = `600 70px ${f.serif}`;
    const y = wrap(c, "Een score met bewijs", M, 246, PAGE_W - 2 * M, 80);
    paragraphs(c, f, [
      "De authenticiteitsscore loopt van 1 tot 100. Een maker die alles zelf produceert zit hoog. Een platform dat alles doorverkoopt zit laag.",
      "Voor elk punt dat een winkel verdient bewaren we een letterlijk citaat van de site van de winkel.",
      "Betalen verandert de score niet. De volledige uitleg staat op de pagina Hoe wij beoordelen.",
    ], y, 32, PAGE_H - 140);
  } else if (pg.kind === "colophon") {
    kicker(c, f, "Colofon", 150);
    paragraphs(c, f, [
      `de webshopgids, week ${d.week}, ${d.year}.`,
      `Uitgave van ${d.publisher}. Naam, adres en KvK-nummer staan onderaan elke pagina van dewebshopgids.nl.`,
      "Alle cijfers komen uit onze eigen controle van de webshops.",
    ], 190, 30, PAGE_H - 140);
  } else {
    c.fillStyle = BLUE_DARK;
    c.fillRect(0, 0, PAGE_W, PAGE_H);
    c.fillStyle = "#fff";
    c.font = `600 96px ${f.serif}`;
    const y = wrap(c, "Volgende week weer een nieuwe gids.", M, 420, PAGE_W - 2 * M, 104);
    c.font = `400 36px ${f.sans}`;
    c.fillStyle = "rgba(255,255,255,.85)";
    wrap(c, "Elke donderdag in je inbox. Aanmelden kan onder de gids.", M, y + 30, PAGE_W - 2 * M, 52);
    c.font = `500 24px ${f.sans}`;
    c.fillText("dewebshopgids.nl", M, PAGE_H - 70);
    return;
  }
  if (pg.kind !== "shop-photo") folio(c, f, d, p);
  gutter(c, p);
}

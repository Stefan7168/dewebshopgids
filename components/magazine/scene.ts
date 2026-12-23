// The 3D magazine: a paper gids on a table. Loaded only after the reader asks for it (see launcher.tsx),
// so the plain gids page never pays for three.js. Everything readable or clickable is real HTML:
// the reading sheet and the shop link are DOM elements on top of the canvas.
import * as THREE from "three";
import { magazinePages, pageTitle, spreadLabels, type MagazineData } from "@/lib/guide/magazine";
import { drawPage, PAGE_H, PAGE_W, STICKER, type Fonts } from "./draw";

const W = 1, H = PAGE_H / PAGE_W, SEG = 40, ROWS = 6, TH = 0.0028;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Leaf = {
  i: number; t: number; target: number; v: number; skew: number; drag: boolean; onRest: (() => void) | null;
  shaped: number; skewShaped: number; mesh: THREE.Mesh; geo: THREE.BufferGeometry; mats: THREE.MeshStandardMaterial[];
  tex: (THREE.CanvasTexture | null)[];
};
type Cam = { tx: number; tz: number; phi: number; dist: number; px: number; pz: number };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
const chevron = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

/** Starts the magazine inside `root`. Returns a function that stops it and frees the GPU memory. */
export function mountMagazine(root: HTMLElement, data: MagazineData, onClose: () => void): () => void {
  const pages = magazinePages(data), LEAVES = pages.length / 2, labels = spreadLabels(data);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const off = new AbortController(), on = { signal: off.signal };
  const css = getComputedStyle(document.body);
  const fonts: Fonts = { serif: `${css.getPropertyValue("--font-serif").trim() || "Georgia"}, Georgia, serif`, sans: css.fontFamily || "Arial, sans-serif" };

  // ---------- DOM ----------
  const canvas = el("canvas", "mag-gl", undefined, { "aria-hidden": "true" });
  const links = el("div", "mag-links");
  const stickerLink = el("a", undefined, undefined, { href: "#" });
  stickerLink.hidden = true;
  links.append(stickerLink);
  const top = el("div", "mag-top");
  const exit = el("button", "mag-quiet", "Gewone weergave", { type: "button" });
  top.append(el("p", "mag-brand", "de webshopgids"), exit);
  const intro = el("div", "mag-intro");
  const openBtn = el("button", "mag-open", "Open de gids", { type: "button" });
  intro.append(openBtn, el("p", undefined, "of tik op het tijdschrift"));
  const bar = el("nav", "mag-bar", undefined, { "aria-label": "Bladeren" });
  bar.hidden = true;
  const prevBtn = el("button", "mag-arrow mag-prev", undefined, { type: "button", "aria-label": "Vorige pagina" });
  prevBtn.innerHTML = chevron("M15 5l-7 7 7 7");
  const nextBtn = el("button", "mag-arrow mag-next", undefined, { type: "button", "aria-label": "Volgende pagina" });
  nextBtn.innerHTML = chevron("M9 5l7 7-7 7");
  const folio = el("div", "mag-folio"), folioLabel = el("p"), strip = el("div", "mag-strip", undefined, { role: "list" });
  folio.append(folioLabel, strip);
  const actions = el("div", "mag-actions");
  const readBtn = el("button", "mag-quiet", "Lees deze pagina", { type: "button" });
  const shutBtn = el("button", "mag-quiet", "Sluit de gids", { type: "button" });
  actions.append(readBtn, shutBtn);
  bar.append(prevBtn, folio, nextBtn, actions);
  const reader = el("div", "mag-reader", undefined, { role: "dialog", "aria-modal": "true", "aria-label": "Pagina lezen" });
  reader.hidden = true;
  const sheet = el("div", "mag-sheet"), readerClose = el("button", "mag-reader-close", "\u2715", { type: "button", "aria-label": "Terug naar het tijdschrift" });
  const readerBody = el("div");
  sheet.append(readerClose, readerBody);
  reader.append(sheet);
  const live = el("p", "sr-only", undefined, { "aria-live": "polite" });
  root.append(canvas, el("div", "mag-vignette"), links, top, intro, bar, reader, live);

  // ---------- renderer ----------
  const vw = () => root.clientWidth || innerWidth, vh = () => root.clientHeight || innerHeight;
  const maxDpr = Math.min(devicePixelRatio || 1, 2);
  let dpr = maxDpr, liveDpr = maxDpr; // liveDpr: resolution while things move, lowered when frames run slow
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: maxDpr < 2, powerPreference: "high-performance" });
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // redrawn only when a page moves
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);

  // Light follows the reader's clock: morning, afternoon, evening lamp.
  const hour = new Date().getHours();
  const mood = hour >= 6 && hour < 11 ? { c: 0xfff1dc, i: 2.6, a: 1.1, p: [-3.2, 5, 1.6], bg: 0x2a1d14 }
    : hour >= 11 && hour < 17 ? { c: 0xffffff, i: 2.7, a: 1.15, p: [-2.2, 6, 2.2], bg: 0x2a1d14 }
    : { c: 0xffd29a, i: 2.5, a: 0.72, p: [-1.8, 4.2, 1.2], bg: 0x160e09 };
  scene.background = new THREE.Color(mood.bg);
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8a6d4c, mood.a));
  const sun = new THREE.DirectionalLight(mood.c, mood.i);
  sun.position.set(mood.p[0], mood.p[1], mood.p[2]);
  sun.castShadow = true;
  const small = Math.min(vw(), vh()) < 700;
  sun.shadow.mapSize.set(small ? 1024 : 1536, small ? 1024 : 1536);
  Object.assign(sun.shadow.camera, { left: -2.7, right: 2.7, top: 1.7, bottom: -1.7, near: 0.5, far: 14 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 5;
  scene.add(sun);

  const aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  const canvasTex = (c: HTMLCanvasElement, repeat = 0) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
    return t;
  };
  const make = (w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d")!, w, h);
    return c;
  };
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const shadowed = <T extends THREE.Object3D>(m: T) => { m.castShadow = m.receiveShadow = true; return m; };

  // Table: planks with grain, drawn once.
  const wood = make(1024, 1024, (g, w, h) => {
    const plank = h / 5;
    for (let r = 0; r < 5; r++) {
      const tone = 96 + rnd() * 26;
      g.fillStyle = `rgb(${tone + 40},${tone},${tone - 38})`;
      g.fillRect(0, r * plank, w, plank);
      for (let i = 0; i < 90; i++) {
        g.strokeStyle = `rgba(${40 + rnd() * 30},${22 + rnd() * 18},10,${0.05 + rnd() * 0.12})`;
        g.lineWidth = 0.6 + rnd() * 1.8;
        const y = r * plank + rnd() * plank, wob = rnd() * 6;
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(w * 0.3, y + wob, w * 0.7, y - wob, w, y);
        g.stroke();
      }
      g.fillStyle = "rgba(20,10,4,.55)";
      g.fillRect(0, r * plank, w, 3);
    }
  });
  const table = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), std({ map: canvasTex(wood, 4), roughness: 0.62 }));
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  scene.add(table);

  // Paper grain as a bump map, so light catches the surface.
  const grainTex = canvasTex(make(256, 256, (g, w, h) => {
    const d = g.createImageData(w, h);
    for (let i = 0; i < d.data.length; i += 4) { const v = 120 + rnd() * 135; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  }), 6);
  grainTex.colorSpace = THREE.NoColorSpace;
  const blank = canvasTex(make(8, 8, (g) => { g.fillStyle = "#f7f6f1"; g.fillRect(0, 0, 8, 8); }));

  // ---------- magazine ----------
  const leaves: Leaf[] = [];
  for (let i = 0; i < LEAVES; i++) {
    const geo = new THREE.BufferGeometry();
    const n = (SEG + 1) * (ROWS + 1);
    const uv = new Float32Array(n * 2), idx: number[] = [];
    for (let r = 0; r <= ROWS; r++) for (let s = 0; s <= SEG; s++) {
      const v = r * (SEG + 1) + s;
      uv[v * 2] = s / SEG; uv[v * 2 + 1] = r / ROWS;
      if (r < ROWS && s < SEG) { const a = v, b = v + 1, c = v + SEG + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    }
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setIndex(idx);
    geo.addGroup(0, idx.length, 0);
    geo.addGroup(0, idx.length, 1);
    const cover = i === 0 || i === LEAVES - 1;
    const mat = (side: THREE.Side) => std({ map: blank, side, roughness: cover ? 0.42 : 0.82, bumpMap: grainTex, bumpScale: cover ? 0.15 : 0.6, shadowSide: THREE.DoubleSide });
    const mats = [mat(THREE.FrontSide), mat(THREE.BackSide)];
    const mesh = shadowed(new THREE.Mesh(geo, mats));
    mesh.frustumCulled = false;
    scene.add(mesh);
    leaves.push({ i, t: 0, target: 0, v: 0, skew: 0.6, drag: false, onRest: null, shaped: -1, skewShaped: 0, mesh, geo, mats, tex: [null, null] });
  }

  // Bend a leaf. t = 0 lies on the right, t = 1 on the left. The free edge leads, like a page held by a finger,
  // and the held corner (skew) runs ahead of the other one, so the page curls on a diagonal.
  function shape(leaf: Leaf) {
    const { t, i } = leaf, p = leaf.geo.attributes.position, nm = leaf.geo.attributes.normal, ds = W / SEG, mid = Math.sin(Math.PI * t);
    const yOff = 0.002 + lerp((LEAVES - 1 - i) * TH, i * TH, t) + mid * LEAVES * TH;
    const rise = t === 0 || t === 1 ? (0.012 * (LEAVES - Math.abs(2 * i - LEAVES + 1))) / LEAVES : 0; // soft rise near the spine
    for (let r = 0; r <= ROWS; r++) {
      const vv = r / ROWS, z = H / 2 - vv * H;
      const tr = clamp(t + leaf.skew * mid * (0.5 - vv) * 0.22, 0, 1);
      const base = tr * Math.PI, bend = 0.8 * Math.sin(Math.PI * tr);
      let x = 0, y = 0;
      for (let s = 0; s <= SEG; s++) {
        const v = r * (SEG + 1) + s, av = base - bend * (1 - (2 * s) / SEG);
        p.setXYZ(v, x, y + yOff + (rise ? Math.exp(-s / 5) * rise : 0), z);
        nm.setXYZ(v, -Math.sin(av), Math.cos(av), 0);
        const a = base - bend * (1 - (2 * (s + 0.5)) / SEG);
        x += Math.cos(a) * ds;
        y += Math.sin(a) * ds;
      }
    }
    p.needsUpdate = true;
    nm.needsUpdate = true;
  }

  // Page textures: the pages in view at once, the rest while the browser is idle, so a turn never waits for drawing.
  const texScale = small ? 0.75 : 1;
  const photos: (HTMLImageElement | undefined)[] = [];
  let disposed = false;
  function makeTex(leaf: Leaf, f: number) {
    if (leaf.tex[f] || disposed) return;
    const c = document.createElement("canvas");
    drawPage(c, data, leaf.i * 2 + f, fonts, texScale, photos);
    const t = canvasTex(c);
    if (f === 1) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1; }
    leaf.tex[f] = t;
    leaf.mats[f].map = t;
    renderer.initTexture(t);
  }
  const ensureTex = (lo: number, hi: number) => { for (const l of leaves) if (l.i >= lo && l.i <= hi) { makeTex(l, 0); makeTex(l, 1); } };
  function redraw(only?: (page: number) => boolean) {
    for (const l of leaves) for (const f of [0, 1]) {
      const t = l.tex[f];
      if (t && (!only || only(l.i * 2 + f))) { drawPage(t.image as HTMLCanvasElement, data, l.i * 2 + f, fonts, texScale, photos); t.needsUpdate = true; }
    }
    render();
  }
  const idle = (fn: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(fn) : setTimeout(fn, 60));
  function prewarm() {
    const todo = leaves.flatMap((l) => [[l, 0], [l, 1]] as [Leaf, number][]);
    const step = () => { const job = todo.shift(); if (!job || disposed) return; makeTex(job[0], job[1]); idle(step); };
    idle(step);
  }
  // Owner photos replace the placeholder when they load. Without CORS headers the browser refuses them and the placeholder stays.
  data.shops.forEach((s, i) => {
    if (!s.photoUrl) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => { if (disposed) return; photos[i] = img; redraw((p) => p === 0 || (pages[p].kind === "shop-photo" && (pages[p] as { shop: number }).shop === i)); };
    img.src = s.photoUrl;
  });

  // ---------- things on the table (decoration only) ----------
  const boxMats = (face: THREE.Texture, side: number, rough: number) => [0, 1, 2, 3, 4, 5].map((k) => std({ color: k === 2 ? 0xffffff : side, map: k === 2 ? face : null, roughness: rough }));
  const tile = make(256, 256, (g, w) => {
    g.fillStyle = "#f4f1ea"; g.fillRect(0, 0, w, w);
    g.strokeStyle = "#24408f"; g.lineWidth = 5; g.strokeRect(14, 14, w - 28, w - 28);
    g.lineWidth = 3;
    for (let k = 0; k < 8; k++) { g.save(); g.translate(w / 2, w / 2); g.rotate((k * Math.PI) / 4); g.beginPath(); g.ellipse(0, -52, 16, 40, 0, 0, Math.PI * 2); g.stroke(); g.restore(); }
    g.fillStyle = "#24408f"; g.beginPath(); g.arc(w / 2, w / 2, 14, 0, Math.PI * 2); g.fill();
  });
  const cup = new THREE.Group();
  const tileMesh = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.022, 0.4), boxMats(canvasTex(tile), 0xe9e4d8, 0.25)));
  tileMesh.position.y = 0.011;
  const ceramic = std({ color: 0xf5f2ec, roughness: 0.22, side: THREE.DoubleSide });
  const wall = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.095, 0.17, 40, 1, true), ceramic));
  wall.position.y = 0.107;
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.095, 40), ceramic);
  bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.024;
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.122, 40), std({ color: 0x2b1608, roughness: 0.08 }));
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = 0.165;
  const handle = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 12, 24, Math.PI * 1.2), ceramic));
  handle.position.set(0.125, 0.105, 0); handle.rotation.z = -Math.PI * 0.6;
  cup.add(tileMesh, wall, bottom, coffee, handle);
  cup.position.set(1.62, 0, -0.62); cup.rotation.y = -0.5;
  const stack = new THREE.Group();
  ["#182c66", "#3a5a40", "#7a5a3a"].forEach((col, k) => {
    const face = make(256, 362, (g, w, h) => {
      g.fillStyle = col; g.fillRect(0, 0, w, h);
      g.fillStyle = "#fff"; g.font = "600 34px Georgia, serif"; g.fillText("de webshop", 18, 46); g.fillText("gids", 18, 82);
      g.fillStyle = "rgba(255,255,255,.2)"; g.fillRect(0, 104, w, 170);
    });
    const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.014, H * 0.92), boxMats(canvasTex(face), 0xefe9dc, 0.5)));
    m.position.set((rnd() - 0.5) * 0.06, 0.008 + k * 0.015, (rnd() - 0.5) * 0.06);
    m.rotation.y = (rnd() - 0.5) * 0.3;
    stack.add(m);
  });
  stack.position.set(-1.95, 0, -0.42); stack.rotation.y = 0.22;
  const pencil = new THREE.Group();
  const tip = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.05, 6), std({ color: 0xe8cfa4, roughness: 0.7 })));
  tip.position.y = 0.335;
  pencil.add(shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.62, 6), std({ color: 0x24408f, roughness: 0.4 }))), tip);
  pencil.rotation.set(Math.PI / 2, 0, 0.9); pencil.position.set(-1.55, 0.013, 0.72);
  scene.add(cup, stack, pencil);

  // ---------- state and motion ----------
  let mode: "table" | "read" | "zoom" = "table";
  let flipped = 0, side: "L" | "R" = "R", single = false;
  const cam: Cam = { tx: 0.5, tz: 0.1, phi: 0.7, dist: 5, px: 0, pz: 0 }, camT: Cam = { ...cam };
  let camDone: (() => void) | null = null;
  let running = false, moving = false, lastT = 0, raf = 0, slow = 0.016, slowFrames = 0;
  let dragging: { leaf: Leaf; fwd: boolean; grab: number } | null = null;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number) => { const id = setTimeout(() => { timers.delete(id); if (!disposed) fn(); }, ms); timers.add(id); };

  const curPage = () => (flipped === 0 ? 0 : flipped === LEAVES ? pages.length - 1 : side === "L" ? flipped * 2 - 1 : flipped * 2);

  // Motion is physics: every leaf is a damped spring pulled to its target and the camera eases to its
  // target, so both can be interrupted at any moment without a jump.
  function kick() { if (!running && !disposed) { running = true; lastT = performance.now(); raf = requestAnimationFrame(frame); } }
  function stepLeaf(l: Leaf, dt: number) {
    const k = l.drag ? 320 : 34, c = 2 * Math.sqrt(k) * (l.drag ? 0.95 : 1);
    l.v += (k * (l.target - l.t) - c * l.v) * dt;
    l.t += l.v * dt;
    if (l.t <= 0) { l.t = 0; if (l.v < 0) l.v = 0; }
    if (l.t >= 1) { l.t = 1; if (l.v > 0) l.v = 0; }
  }
  function frame(now: number) {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    let active = false;
    for (const l of leaves) {
      if (l.t === l.target && l.v === 0) continue;
      if (reduced) { l.t = l.target; l.v = 0; } else for (let q = 0; q < 3; q++) stepLeaf(l, dt / 3);
      if (!l.drag && Math.abs(l.target - l.t) < 0.0006 && Math.abs(l.v) < 0.004) {
        l.t = l.target; l.v = 0;
        if (l.onRest) { const f = l.onRest; l.onRest = null; f(); }
      } else active = true;
    }
    const s = reduced ? 1 : 1 - Math.exp(-dt * 6.5);
    let camMoving = false;
    for (const k of Object.keys(camT) as (keyof Cam)[]) {
      const d = camT[k] - cam[k];
      if (Math.abs(d) > 0.0004) { cam[k] += d * s; camMoving = true; } else cam[k] = camT[k];
      if (Math.abs(d) > 0.01 && k !== "px" && k !== "pz") active = true;
    }
    if (!active && camDone) { const f = camDone; camDone = null; f(); }
    moving = active;
    // Adaptive resolution: if frames run slow while things move, draw fewer pixels. At rest, one sharp frame.
    slow = slow * 0.9 + dt * 0.1;
    if (active && slow > 0.021 && liveDpr > 1 && ++slowFrames > 12) { liveDpr = Math.max(1, liveDpr - 0.25); slowFrames = 0; }
    const going = active || camMoving || !!dragging;
    const want = going ? liveDpr : maxDpr;
    if (want !== dpr) { dpr = want; renderer.setPixelRatio(dpr); }
    render();
    if (going) raf = requestAnimationFrame(frame); else running = false;
  }
  function render() {
    if (disposed) return;
    for (const l of leaves) if (l.t !== l.shaped || l.skew !== l.skewShaped) { shape(l); l.shaped = l.t; l.skewShaped = l.skew; renderer.shadowMap.needsUpdate = true; }
    camera.position.set(cam.tx + cam.px, cam.dist * Math.sin(cam.phi), cam.tz + cam.pz + cam.dist * Math.cos(cam.phi));
    camera.lookAt(cam.tx, 0, cam.tz);
    renderer.render(scene, camera);
    placeLink();
  }

  // Camera targets per mode. The distance is fitted to the screen so the pages always fill it.
  function view(): Omit<Cam, "px" | "pz"> {
    const aspect = vw() / vh(), tanV = Math.tan((camera.fov * Math.PI) / 360);
    const fit = (hw: number, hh: number) => Math.max(hw / (tanV * aspect), hh / tanV);
    const closedX = flipped === 0 ? W / 2 : flipped === LEAVES ? -W / 2 : 0;
    if (mode === "table") return { tx: W / 2, tz: 0.12, phi: 0.95, dist: fit(aspect < 1 ? 0.95 : 2.3, 1.25) };
    const pageX = flipped === 0 ? W / 2 : flipped === LEAVES ? -W / 2 : side === "L" ? -W / 2 : W / 2;
    if (mode === "zoom") return { tx: pageX, tz: 0, phi: 1.5, dist: fit(W / 2 + 0.01, H / 2 + 0.01) };
    if (single) return { tx: pageX, tz: 0.1, phi: 1.46, dist: fit(W / 2 + 0.05, H / 2 + 0.2) };
    const hw = closedX ? W / 2 + 0.35 : W + 0.12, low = vh() < 520; // low: a phone on its side
    return { tx: closedX, tz: low ? 0.05 : 0.09, phi: low ? 1.46 : 1.4, dist: fit(hw, H / 2 + (low ? 0.1 : 0.22)) };
  }
  function moveCamera(done?: () => void) { Object.assign(camT, view()); camDone = done ?? null; kick(); }

  // Lay the leaves so that n of them are on the left, one after another.
  function goFlipped(n: number, after?: () => void) {
    n = clamp(n, 0, LEAVES);
    const from = flipped, dir = Math.sign(n - from);
    flipped = n;
    ensureTex(Math.min(from, n) - 2, Math.max(from, n) + 1);
    let last: Leaf | null = null, k = 0;
    for (let i = dir > 0 ? from : from - 1; dir > 0 ? i < n : i >= n; i += dir || 1) {
      const leaf = leaves[i];
      last = leaf;
      later(() => { leaf.skew = 0.7; leaf.target = dir > 0 ? 1 : 0; kick(); }, reduced ? 0 : k++ * 110);
    }
    if (last) last.onRest = after ?? null; else after?.();
    updateUI();
    if (mode !== "table") moveCamera();
  }
  function goPage(p: number) {
    p = clamp(p, 0, pages.length - 1);
    if (mode === "table") openMag(false);
    side = p % 2 ? "L" : "R";
    goFlipped(Math.ceil(p / 2));
  }
  const next = () => (mode === "table" ? openMag() : single ? goPage(curPage() + 1) : goFlipped(flipped + 1));
  const prev = () => (single ? goPage(curPage() - 1) : goFlipped(flipped - 1));

  function openMag(flipCover = true) {
    mode = "read";
    root.classList.add("mag-is-open");
    bar.hidden = false;
    if (flipCover) { side = "L"; goFlipped(1, hintOnce); } else moveCamera();
  }
  function closeMag() {
    mode = "table";
    root.classList.remove("mag-is-open");
    bar.hidden = true;
    goFlipped(0);
    moveCamera();
    openBtn.focus();
  }
  // The page corner lifts once to show that pages can be turned.
  let hinted = false;
  function hintOnce() {
    if (hinted || reduced || flipped >= LEAVES) return;
    hinted = true;
    const leaf = leaves[flipped];
    later(() => {
      if (leaf.t !== 0 || dragging) return;
      leaf.skew = 1; leaf.target = 0.16; kick();
      later(() => { if (!leaf.drag && leaf.target === 0.16) { leaf.target = 0; kick(); } }, 520);
    }, 450);
  }

  // ---------- reading sheet (real HTML) ----------
  function readerContent(p: number): Node[] {
    const pg = pages[p], out: Node[] = [];
    const paras = (ts: (string | null)[]) => ts.forEach((t) => t && out.push(el("p", undefined, t)));
    if (pg.kind === "shop-photo" || pg.kind === "shop-text") {
      const s = data.shops[pg.shop];
      out.push(el("p", "mag-kicker", [s.category, s.city].filter(Boolean).join(" \u00b7 ")), el("h2", undefined, s.name));
      paras(s.paragraphs);
      const dl = el("dl");
      const rows: [string, string][] = s.score != null ? [["Authenticiteitsscore", `${s.score} van 100`], ...s.facts] : s.scoreText ? [["Score", s.scoreText], ...s.facts] : s.facts;
      for (const [k, v] of rows) { const row = el("div"); row.append(el("dt", undefined, k), el("dd", undefined, v)); dl.append(row); }
      out.push(dl, el("a", "mag-cta", `Bekijk ${s.name} \u2192`, { href: `/webshop/${s.slug}` }));
    } else if (pg.kind === "contents") {
      out.push(el("p", "mag-kicker", "In dit nummer"));
      const ol = el("ol");
      data.shops.forEach((s, i) => {
        const li = el("li"), b = el("button", "mag-jump", s.name, { type: "button" });
        b.addEventListener("click", () => { closeReader(); goPage(3 + i * 2); }, on);
        li.append(b);
        ol.append(li);
      });
      out.push(ol);
    } else if (pg.kind === "method") {
      out.push(el("p", "mag-kicker", "Zo beoordelen we"), el("h2", undefined, "Een score met bewijs"));
      paras(["De authenticiteitsscore loopt van 1 tot 100. Voor elk punt dat een winkel verdient bewaren we een letterlijk citaat van de site van de winkel. Betalen verandert de score niet."]);
      out.push(el("a", "mag-cta", "Lees de volledige uitleg \u2192", { href: "/hoe-wij-beoordelen" }));
    } else {
      out.push(el("p", "mag-kicker", `de webshopgids \u00b7 week ${data.week}, ${data.year}`), el("h2", undefined, data.title));
      paras([data.intro, ...data.letter]);
    }
    return out;
  }
  let lastFocus: Element | null = null;
  function openReader(p: number) {
    readerBody.replaceChildren(...readerContent(p));
    reader.hidden = false;
    lastFocus = document.activeElement;
    readerClose.focus();
  }
  function closeReader() {
    if (reader.hidden) return;
    reader.hidden = true;
    if (mode === "zoom") { mode = "read"; moveCamera(); }
    if (lastFocus instanceof HTMLElement) lastFocus.focus();
  }
  function zoomTo(p: number) {
    if (mode === "table") return;
    if (!single && flipped > 0 && flipped < LEAVES) side = p % 2 ? "L" : "R";
    mode = "zoom";
    moveCamera(() => openReader(p));
  }

  // The shop sticker is painted on the page; a real link sits exactly over it.
  const v3 = new THREE.Vector3();
  function placeLink() {
    const pg = pages[flipped * 2];
    const show = mode === "read" && !moving && !dragging && flipped > 0 && flipped < LEAVES && pg?.kind === "shop-text" && (!single || side === "R");
    stickerLink.hidden = !show;
    if (!show || pg?.kind !== "shop-text") return;
    const s = data.shops[pg.shop];
    stickerLink.href = `/webshop/${s.slug}`;
    stickerLink.setAttribute("aria-label", `Bekijk ${s.name}`);
    v3.set(STICKER.u * W, 0.03, (STICKER.v - 0.5) * H).project(camera);
    const x = (v3.x * 0.5 + 0.5) * vw(), y = (-v3.y * 0.5 + 0.5) * vh();
    v3.set((STICKER.u + STICKER.r) * W, 0.03, (STICKER.v - 0.5) * H).project(camera);
    const r = Math.abs((v3.x * 0.5 + 0.5) * vw() - x);
    Object.assign(stickerLink.style, { left: `${x}px`, top: `${y}px`, width: `${r * 2}px`, height: `${r * 2}px` });
  }

  // ---------- input ----------
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function onTable(e: { clientX: number; clientY: number }): THREE.Vector3 | null {
    const b = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    return ray.ray.intersectPlane(ground, hit) ? hit : null;
  }
  const onMag = (p: THREE.Vector3 | null): p is THREE.Vector3 => !!p && Math.abs(p.z) <= H / 2 && p.x <= (flipped < LEAVES ? W : 0) && p.x >= (flipped > 0 ? -W : 0);
  let down: { x: number; y: number; gx: number; gz: number; mag: boolean } | null = null, lastTap = 0;

  canvas.addEventListener("pointerdown", (e) => {
    const p = onTable(e);
    down = { x: e.clientX, y: e.clientY, gx: p ? p.x : 0, gz: p ? p.z : 0, mag: onMag(p) };
    canvas.setPointerCapture(e.pointerId);
  }, on);
  canvas.addEventListener("pointermove", (e) => {
    if (!down) {
      if (mode !== "zoom" && e.pointerType === "mouse" && !reduced) { // slight look-around with the mouse
        camT.px = (e.clientX / vw() - 0.5) * 0.14; camT.pz = (e.clientY / vh() - 0.5) * 0.09; kick();
      }
      return;
    }
    if (!dragging && mode === "read" && down.mag && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) {
      let fwd = down.gx > 0;
      if (single) {
        // One page in view: a swipe either turns the leaf or slides to the other page of the spread.
        fwd = e.clientX < down.x;
        const left = curPage() % 2 === 1;
        if (fwd === left && flipped > 0 && flipped < LEAVES) { down = null; return goPage(curPage() + (fwd ? 1 : -1)); }
      }
      const leaf = fwd ? leaves[flipped] : leaves[flipped - 1];
      if (leaf) {
        dragging = { leaf, fwd, grab: Math.max(0.25, Math.abs(down.gx)) };
        leaf.drag = true;
        leaf.onRest = null;
        leaf.skew = clamp(down.gz / (H / 2), -1, 1) * 1.2; // the held corner leads
        ensureTex(flipped - 2, flipped + 1);
        canvas.classList.add("mag-dragging");
        kick();
      }
    }
    if (dragging) {
      const p = onTable(e);
      if (p) dragging.leaf.target = clamp(Math.acos(clamp(p.x / dragging.grab, -1, 1)) / Math.PI, 0.001, 0.999);
    }
  }, on);
  const release = (e: PointerEvent) => {
    if (!down) return;
    const d = down;
    down = null;
    canvas.classList.remove("mag-dragging");
    if (dragging) {
      const { leaf, fwd } = dragging;
      dragging = null;
      leaf.drag = false;
      // A flick counts: where the page would land decides, not only where it was let go.
      const landing = leaf.t + leaf.v * 0.22;
      const to = (fwd ? landing > 0.28 : landing > 0.72) ? 1 : 0;
      const n = to === 1 ? leaf.i + 1 : leaf.i;
      if (single && n !== flipped) side = n > flipped ? "L" : "R";
      flipped = n;
      leaf.target = to;
      updateUI();
      moveCamera();
      return;
    }
    if (e.type === "pointercancel" || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return;
    const p = onTable(e);
    if (!onMag(p)) return;
    if (mode === "table") return openMag();
    if (mode !== "read") return;
    // The outer edge of a page turns it at once. Anywhere else, a double tap opens the reading sheet.
    if (Math.abs(p.x) > W * 0.72) { lastTap = 0; return p.x > 0 ? next() : prev(); }
    const now = performance.now();
    if (now - lastTap < 450) { lastTap = 0; return zoomTo(clamp(p.x >= 0 ? flipped * 2 : flipped * 2 - 1, 0, pages.length - 1)); }
    lastTap = now;
  };
  canvas.addEventListener("pointerup", release, on);
  canvas.addEventListener("pointercancel", release, on);

  addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); return reader.hidden ? onClose() : closeReader(); }
    if (!reader.hidden) return;
    if (e.key === "ArrowRight" || e.key === "PageDown") next();
    else if (e.key === "ArrowLeft" || e.key === "PageUp") prev();
    else if (e.key === "Home") goPage(0);
    else if (e.key === "End") goPage(pages.length - 1);
    else return;
    e.preventDefault();
  }, on);

  // ---------- controls ----------
  let folioText = "";
  labels.forEach((label, k) => {
    const b = el("button", "mag-tick", undefined, { type: "button", role: "listitem", "aria-label": `Ga naar ${label}` });
    b.addEventListener("click", () => goPage(k === 0 ? 0 : k * 2 - 1), on);
    const peek = () => { folioLabel.textContent = label; };
    const unpeek = () => { folioLabel.textContent = folioText; };
    b.addEventListener("pointerenter", peek, on);
    b.addEventListener("focus", peek, on);
    b.addEventListener("pointerleave", unpeek, on);
    b.addEventListener("blur", unpeek, on);
    strip.append(b);
  });
  openBtn.addEventListener("click", () => openMag(), on);
  nextBtn.addEventListener("click", next, on);
  prevBtn.addEventListener("click", prev, on);
  shutBtn.addEventListener("click", closeMag, on);
  readBtn.addEventListener("click", () => zoomTo(curPage()), on);
  exit.addEventListener("click", onClose, on);
  readerClose.addEventListener("click", closeReader, on);
  reader.addEventListener("click", (e) => { if (e.target === reader) closeReader(); }, on);

  function updateUI() {
    const p = curPage(), both = !single && flipped > 0 && flipped < LEAVES;
    [...strip.children].forEach((b, k) => { b.setAttribute("aria-current", String(k === flipped)); b.classList.toggle("mag-read", k < flipped); });
    prevBtn.disabled = p === 0;
    nextBtn.disabled = p === pages.length - 1;
    const title = pageTitle(data, pages[both ? flipped * 2 : p]);
    folioText = flipped === 0 ? "Cover" : flipped === LEAVES ? "Achterkant" : both ? `${title} \u00b7 ${flipped * 2}\u2013${flipped * 2 + 1}` : `${title} \u00b7 ${p + 1}`;
    folioLabel.textContent = folioText;
    live.textContent = both ? `Pagina ${flipped * 2} en ${flipped * 2 + 1}: ${title}` : `Pagina ${p + 1}: ${title}`;
  }
  function resize() {
    renderer.setSize(vw(), vh(), false);
    renderer.shadowMap.needsUpdate = true;
    camera.aspect = vw() / vh();
    camera.updateProjectionMatrix();
    single = vh() > vw() * 1.15; // any upright screen shows one page at a time
    Object.assign(camT, view());
    Object.assign(cam, camT);
    render();
  }
  addEventListener("resize", resize, on);

  // Nothing but the pages and the camera ever moves: skip the per-frame matrix work for everything else.
  scene.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  scene.updateMatrixWorld(true);
  renderer.shadowMap.needsUpdate = true;
  ensureTex(0, 1);
  prewarm();
  updateUI();
  resize();
  openBtn.focus();
  document.fonts?.ready.then(() => { if (!disposed) redraw(); });

  return () => {
    disposed = true;
    off.abort();
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout);
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) { m.map?.dispose(); m.dispose(); }
    });
    grainTex.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    root.replaceChildren();
    root.classList.remove("mag-is-open");
  };
}

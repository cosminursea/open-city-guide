// Line drawing of a landmark per city guide, used as the cover until a photo is set.
// House style, so every city matches: 240×300 canvas (same shape as the portrait cards), landmark
// standing on the shared ground line (y 274), no fills, no text, two line weights set in global.css:
// `M` for silhouettes and main structure, `F` (fine) for openings, mouldings and ornament.
// Openings are always framed (reveal, sill, mullions), so nothing reads as a bare hole.
// To add a city: add its file name (e.g. "ghent") to LANDMARKS, drawn with the helpers below.

type Seg = string | false | null | undefined | Seg[];
let out: { m: string[]; f: string[] } = { m: [], f: [] };
const push = (to: string[], p: Seg[]) => { for (const s of p) Array.isArray(s) ? push(to, s) : s && to.push(s); };
const M = (...p: Seg[]) => push(out.m, p);
const F = (...p: Seg[]) => push(out.f, p);

const G = 274;
const n = (v: number) => Math.round(v * 100) / 100;
const range = (k: number) => Array.from({ length: k }, (_, i) => i);
/** k positions evenly spread from a to b, ends included. */
const spread = (k: number, a: number, b: number) => range(k).map((i) => (k === 1 ? (a + b) / 2 : a + ((b - a) * i) / (k - 1)));
/** Runs fn for the left (s = -1) and right (s = 1) half, for mirror-symmetric parts. */
const sym = (fn: (s: number) => void) => { fn(-1); fn(1); };
const line = (...pts: number[]) => "M" + range(pts.length / 2).map((i) => `${n(pts[2 * i])} ${n(pts[2 * i + 1])}`).join("L");
const hl = (x0: number, x1: number, y: number) => `M${n(x0)} ${n(y)}H${n(x1)}`;
const vl = (x: number, y0: number, y1: number) => `M${n(x)} ${n(y0)}V${n(y1)}`;

// Shapes. Centre-based (cx, bottom y) so mirrored parts line up exactly.
const rect = (x: number, y: number, w: number, h: number) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;
const box = (cx: number, yb: number, w: number, h: number) => rect(cx - w / 2, yb - h, w, h);
const circ = (cx: number, cy: number, r: number) => `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0`;
const ell = (cx: number, cy: number, rx: number, ry: number) => `M${n(cx - rx)} ${n(cy)}a${n(rx)} ${n(ry)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-2 * rx)} 0`;
/** Round arch, closed along the bottom unless open. */
const archP = (cx: number, yb: number, w: number, h: number, open = false) => {
  const r = w / 2, ys = yb - h + r;
  return `M${n(cx - r)} ${n(yb)}V${n(ys)}A${n(r)} ${n(r)} 0 0 1 ${n(cx + r)} ${n(ys)}V${n(yb)}${open ? "" : "Z"}`;
};
/** Pointed (equilateral) gothic arch. */
const lancetP = (cx: number, yb: number, w: number, h: number, open = false) => {
  const r = w / 2, ys = yb - h + w * 0.866;
  return `M${n(cx - r)} ${n(yb)}V${n(ys)}A${n(w)} ${n(w)} 0 0 1 ${n(cx)} ${n(yb - h)}A${n(w)} ${n(w)} 0 0 1 ${n(cx + r)} ${n(ys)}V${n(yb)}${open ? "" : "Z"}`;
};
/** Parabolic arch (Gaudí). */
const paraP = (cx: number, yb: number, w: number, h: number, open = false) => `M${n(cx - w / 2)} ${n(yb)}Q${n(cx)} ${n(yb - 2 * h)} ${n(cx + w / 2)} ${n(yb)}${open ? "" : "Z"}`;
/** Dome profile from (cx-rx, yb) over to (cx+rx, yb); k shapes the shoulder (0.55 ≈ ellipse, lower is more pointed). */
const domeP = (cx: number, yb: number, rx: number, h: number, k = 0.55, pt = 0) =>
  `M${n(cx - rx)} ${n(yb)}C${n(cx - rx)} ${n(yb - h * k)} ${n(cx - rx * k)} ${n(yb - h + pt)} ${n(cx)} ${n(yb - h)}C${n(cx + rx * k)} ${n(yb - h + pt)} ${n(cx + rx)} ${n(yb - h * k)} ${n(cx + rx)} ${n(yb)}`;
/** Meridian lines on a domeP, at fractions of its half width. */
const ribs = (cx: number, yb: number, rx: number, h: number, fr: number[], k = 0.55, pt = 0) =>
  fr.map((f) => `M${n(cx + f * rx)} ${n(yb)}C${n(cx + f * rx)} ${n(yb - h * k)} ${n(cx + f * rx * k)} ${n(yb - h + pt)} ${n(cx)} ${n(yb - h)}`);
/** Mirror-symmetric outline: left half as cubic segments from its outer foot to the axis, as [c1x,c1y,c2x,c2y,x,y] offsets from cx. */
const symC = (cx: number, x0: number, y0: number, segs: number[][]) => {
  const pts = [[x0, y0], ...segs.map((s) => [s[4], s[5]])];
  const L = segs.map((s) => `C${n(cx + s[0])} ${n(s[1])} ${n(cx + s[2])} ${n(s[3])} ${n(cx + s[4])} ${n(s[5])}`).join("");
  const R = segs.slice().reverse().map((s, i) => { const p = pts[segs.length - 1 - i]; return `C${n(cx - s[2])} ${n(s[3])} ${n(cx - s[0])} ${n(s[1])} ${n(cx - p[0])} ${n(p[1])}`; }).join("");
  return `M${n(cx + x0)} ${n(y0)}${L}${R}`;
};

// Openings and ornament. These draw straight away.
const sill = (cx: number, y: number, w: number) => F(hl(cx - w / 2 - 1.3, cx + w / 2 + 1.3, y + 1.3));
/** Rectangular window: frame, reveal, sash bars, sill. */
const winR = (cx: number, yb: number, w: number, h: number, o: { bars?: boolean; tr?: number; sill?: boolean; head?: boolean } = {}) => {
  const i = Math.min(1.3, w * 0.17), { bars = w >= 6, tr = h >= 10 ? 0.38 : 0, sill: s = true, head = false } = o;
  F(box(cx, yb, w, h));
  if (w >= 4) F(box(cx, yb - i, w - 2 * i, h - 2 * i));
  if (bars) F(vl(cx, yb - i, yb - h + i));
  if (tr) F(hl(cx - w / 2 + i, cx + w / 2 - i, yb - h + i + (h - 2 * i) * tr));
  if (s) sill(cx, yb, w);
  if (head) F(hl(cx - w / 2 - 1.3, cx + w / 2 + 1.3, yb - h - 1.6), hl(cx - w / 2 - 1.3, cx + w / 2 + 1.3, yb - h - 3));
};
/** Round-headed window: frame, reveal, mullion and transom at the springing, sill. */
const winA = (cx: number, yb: number, w: number, h: number, o: { bars?: boolean; sill?: boolean; key?: boolean } = {}) => {
  const i = Math.min(1.3, w * 0.17), { bars = w >= 6, sill: s = true, key = false } = o, ys = yb - h + w / 2;
  F(archP(cx, yb, w, h));
  if (w >= 4) F(archP(cx, yb - i, w - 2 * i, h - 2 * i));
  if (bars) F(vl(cx, yb - i, yb - h + i), hl(cx - w / 2 + i, cx + w / 2 - i, ys));
  if (s) sill(cx, yb, w);
  if (key) F(`M${n(cx - 1.3)} ${n(yb - h - 1.6)}L${n(cx - 0.8)} ${n(yb - h + 1.6)}H${n(cx + 0.8)}L${n(cx + 1.3)} ${n(yb - h - 1.6)}Z`);
};
/** Gothic window: frame, reveal and, when wide enough, two lights under a roundel. */
const winL = (cx: number, yb: number, w: number, h: number, o: { sill?: boolean; lights?: number } = {}) => {
  const i = Math.min(1.3, w * 0.15), { sill: s = true, lights = w >= 9 ? 2 : 0 } = o;
  F(lancetP(cx, yb, w, h));
  if (w >= 4) F(lancetP(cx, yb - i, w - 2 * i, h - 2 * i));
  const wi = w - 2 * i, ys = yb - h + i + wi * 0.866;
  if (lights === 2) {
    const ws = wi / 2, apex = ys - ws * 0.866, top = yb - h + i;
    sym((d) => F(`M${n(cx + (d * wi) / 2)} ${n(ys)}A${n(ws)} ${n(ws)} 0 0 ${d < 0 ? 1 : 0} ${n(cx + (d * ws) / 2)} ${n(apex)}A${n(ws)} ${n(ws)} 0 0 ${d < 0 ? 1 : 0} ${n(cx)} ${n(ys)}`));
    F(vl(cx, yb - i, ys), circ(cx, (apex + top) / 2 + 0.6, Math.max(0.9, (apex - top) * 0.3)));
  } else if (lights === 1) F(vl(cx, yb - i, ys));
  if (s) sill(cx, yb, w);
};
/** Doorway with stepped archivolts, leaves and tympanum. */
const door = (cx: number, yb: number, w: number, h: number, kind: "a" | "l" | "r" = "a", rings = 2) => {
  const P = kind === "a" ? archP : kind === "l" ? lancetP : (x: number, y: number, ww: number, hh: number, o?: boolean) => `M${n(x - ww / 2)} ${n(y)}V${n(y - hh)}H${n(x + ww / 2)}V${n(y)}${o ? "" : "Z"}`;
  const d = Math.min(2, w * 0.1);
  M(P(cx, yb, w, h, true));
  for (let k = 1; k <= rings; k++) F(P(cx, yb, w - 2 * k * d, h - k * d, true));
  const wi = w - 2 * rings * d, hi = h - rings * d, spring = kind === "r" ? yb - hi * 0.72 : yb - hi + (kind === "a" ? wi / 2 : wi * 0.866);
  F(hl(cx - wi / 2, cx + wi / 2, spring), vl(cx, yb, spring));
  if (wi >= 8) F(box(cx - wi / 4, yb - 2, wi / 2 - 3, (yb - spring) * 0.5), box(cx + wi / 4, yb - 2, wi / 2 - 3, (yb - spring) * 0.5));
};
/** Rose window with cusped tracery. */
const rose = (cx: number, cy: number, r: number, k = 12) => {
  M(circ(cx, cy, r));
  F(circ(cx, cy, r * 0.82), circ(cx, cy, r * 0.24));
  const ri = r * 0.82, step = (2 * Math.PI) / k, rr = ri * Math.sin(step / 2) * 1.05;
  range(k).forEach((j) => {
    const a = j * step, b = a + step, p = (ang: number, rad: number) => `${n(cx + Math.sin(ang) * rad)} ${n(cy - Math.cos(ang) * rad)}`;
    F(`M${p(a, r * 0.24)}L${p(a, ri)}`);
    if (r >= 6) F(`M${p(a, ri)}A${n(rr)} ${n(rr)} 0 0 0 ${p(b, ri)}`);
  });
};
/** Clock face with chapter ring, hour marks and hands. */
const clock = (cx: number, cy: number, r: number, frame = false) => {
  M(circ(cx, cy, r));
  F(circ(cx, cy, r * 0.8), circ(cx, cy, Math.max(0.6, r * 0.08)));
  range(12).forEach((j) => { const a = (j * Math.PI) / 6; F(line(cx + Math.sin(a) * r * 0.84, cy - Math.cos(a) * r * 0.84, cx + Math.sin(a) * r * (j % 3 ? 0.93 : 0.97), cy - Math.cos(a) * r * (j % 3 ? 0.93 : 0.97))); });
  F(line(cx, cy, cx + r * 0.36, cy - r * 0.42), line(cx, cy, cx - r * 0.12, cy - r * 0.64));
  if (frame) F(box(cx, cy + r + 2, 2 * r + 4, 2 * r + 4));
};
/** Projecting cornice: main crown line with a fine bed moulding under it. */
const cornice = (x0: number, x1: number, y: number, d = 2.5) => { M(hl(x0 - d, x1 + d, y)); F(hl(x0 - d * 0.5, x1 + d * 0.5, y + 1.8)); };
const dentils = (x0: number, x1: number, y: number, h = 1.8, step = 3) => F(spread(Math.max(2, Math.round((x1 - x0) / step) + 1), x0, x1).map((x) => vl(x, y, y + h)));
/** Classical column; cap "d" Doric, "i" Ionic, "c" Corinthian. */
const column = (cx: number, yb: number, yt: number, w: number, cap: "d" | "i" | "c" = "d", flutes = 2, base = true) => {
  const wt = w * 0.86, bh = base ? 2.2 : 0, ch = cap === "c" ? 5 : 3.6;
  M(line(cx - w / 2, yb - bh, cx - wt / 2, yt + ch), line(cx + w / 2, yb - bh, cx + wt / 2, yt + ch));
  if (base) F(rect(cx - w / 2 - 1.2, yb - 1.1, w + 2.4, 1.1), rect(cx - w / 2 - 0.6, yb - bh, w + 1.2, 1.1));
  F(rect(cx - wt / 2 - 1.6, yt, wt + 3.2, 1.6));
  if (cap === "d") F(`M${n(cx - wt / 2)} ${n(yt + ch)}Q${n(cx - wt / 2 - 1.2)} ${n(yt + 2)} ${n(cx - wt / 2 - 1.6)} ${n(yt + 1.6)}M${n(cx + wt / 2)} ${n(yt + ch)}Q${n(cx + wt / 2 + 1.2)} ${n(yt + 2)} ${n(cx + wt / 2 + 1.6)} ${n(yt + 1.6)}`, hl(cx - wt / 2, cx + wt / 2, yt + ch));
  if (cap === "i") F(circ(cx - wt / 2 - 0.4, yt + 2.6, 1.1), circ(cx + wt / 2 + 0.4, yt + 2.6, 1.1), hl(cx - wt / 2 + 0.8, cx + wt / 2 - 0.8, yt + ch));
  if (cap === "c") F(`M${n(cx - wt / 2)} ${n(yt + ch)}Q${n(cx - wt / 2)} ${n(yt + 2.4)} ${n(cx - wt / 2 - 1.4)} ${n(yt + 1.6)}M${n(cx + wt / 2)} ${n(yt + ch)}Q${n(cx + wt / 2)} ${n(yt + 2.4)} ${n(cx + wt / 2 + 1.4)} ${n(yt + 1.6)}`, `M${n(cx - wt / 4)} ${n(yt + ch)}Q${n(cx)} ${n(yt + 1.8)} ${n(cx + wt / 4)} ${n(yt + ch)}`, hl(cx - wt / 2, cx + wt / 2, yt + ch));
  range(flutes).forEach((j) => { const f = (j + 1) / (flutes + 1) - 0.5; F(line(cx + f * w * 0.9, yb - bh - 1.5, cx + f * wt * 0.9, yt + ch + 1.5)); });
};
/** Gothic pinnacle: shaft with a blind lancet, ledge, crocketed spirelet and knob. */
const pinnacle = (cx: number, yb: number, w: number, h: number, crockets = true) => {
  const hs = h * 0.38, ys = yb - hs, top = yb - h;
  M(vl(cx - w / 2, yb, ys), vl(cx + w / 2, yb, ys), line(cx - w / 2 - 0.5, ys, cx, top, cx + w / 2 + 0.5, ys), hl(cx - w / 2 - 0.5, cx + w / 2 + 0.5, ys));
  if (w >= 4 && hs >= 8) F(lancetP(cx, yb - 1.5, w * 0.5, hs - 3));
  if (crockets) { const k = Math.max(1, Math.floor((ys - top) / 5) - 1); range(k).forEach((j) => { const t = (j + 1) / (k + 1), y = ys - (ys - top) * t, hw = (w / 2 + 0.5) * (1 - t); sym((s) => F(line(cx + s * hw, y, cx + s * (hw + 1.3), y - 1.1))); }); }
  F(circ(cx, top - 1.1, 1.1));
};
/** Spire with crockets on its edges and fine bands. */
const spire = (cx: number, yb: number, w: number, h: number, bands = 3, crockets = true) => {
  const top = yb - h;
  M(line(cx - w / 2, yb, cx, top, cx + w / 2, yb));
  spread(bands + 2, yb, top).slice(1, -1).forEach((y) => { const hw = (w / 2) * ((y - top) / h); F(hl(cx - hw, cx + hw, y)); });
  if (crockets) { const k = Math.floor(h / 7); range(k).forEach((j) => { const t = (j + 0.6) / (k + 0.4), y = yb - h * t, hw = (w / 2) * (1 - t); sym((s) => F(line(cx + s * hw, y, cx + s * (hw + 1.4), y - 1.2))); }); }
};
const cross = (cx: number, y: number, s = 3) => F(vl(cx, y, y - s * 2.6), hl(cx - s * 0.75, cx + s * 0.75, y - s * 1.75));
const knob = (cx: number, y: number, r = 1.4, stem = 3) => F(vl(cx, y, y - stem), circ(cx, y - stem - r, r));
/** Battlements along y, merlons rising h. */
const crenels = (x0: number, x1: number, y: number, h = 4, mw = 4, fine = false) => {
  const k = Math.max(3, Math.round((x1 - x0) / mw) | 1), st = (x1 - x0) / k;
  let d = `M${n(x0)} ${n(y)}`;
  range(k).forEach((j) => { const xa = x0 + j * st, xb = xa + st; d += j % 2 === 0 ? `V${n(y - h)}H${n(xb)}V${n(y)}` : `H${n(xb)}`; });
  (fine ? F : M)(d);
};
const balustrade = (x0: number, x1: number, yb: number, h = 5, step = 2.6) => {
  M(hl(x0, x1, yb - h)); F(hl(x0, x1, yb - h + 1.2), hl(x0, x1, yb));
  F(spread(Math.max(2, Math.round((x1 - x0) / step)), x0 + step / 2, x1 - step / 2).map((x) => vl(x, yb, yb - h + 1.2)));
};
/** Coursed stonework: fine horizontal joints with staggered vertical joints. */
const ashlar = (x0: number, x1: number, y0: number, y1: number, ch = 6, bw = 12) => {
  const rows = Math.floor((y1 - y0) / ch);
  range(rows).forEach((j) => { const y = y1 - (j + 1) * ch; if (y > y0 + 0.5) F(hl(x0, x1, y)); for (let x = x0 + (j % 2 ? bw / 2 : bw); x < x1 - 2; x += bw) F(vl(x, y + ch, Math.max(y, y0))); });
};
/** Calm water below the ground line: staggered dashes narrowing with distance. */
const water = (rows = 3, x0 = 30, x1 = 210) => {
  range(rows).forEach((j) => {
    const y = G + 7 + j * 6, inset = j * 22, a = x0 + inset, b = x1 - inset, seg = 22 - j * 4, gap = 8;
    for (let x = a + ((j % 2) * (seg + gap)) / 2; x + seg <= b; x += seg + gap) F(hl(x, x + seg, y));
  });
};
const ground = (x0 = 24, x1 = 216) => M(hl(x0, x1, G));
/** Gable roof triangle with a fine parallel inner line (verge). */
const gable = (x0: number, x1: number, y: number, apex: number, inset = 2.2) => {
  const cx = (x0 + x1) / 2;
  M(line(x0, y, cx, apex, x1, y));
  const k = inset / ((x1 - x0) / 2);
  F(line(x0 + inset * 1.6, y - 0.01, cx, apex + inset * 1.9 + k, x1 - inset * 1.6, y - 0.01));
};
/** Small statue silhouette standing on y. */
const statue = (cx: number, y: number, h = 12) => {
  const s = h / 12;
  F(`M${n(cx - 2.2 * s)} ${n(y)}L${n(cx - 1.5 * s)} ${n(y - 7 * s)}Q${n(cx)} ${n(y - 8.6 * s)} ${n(cx + 1.5 * s)} ${n(y - 7 * s)}L${n(cx + 2.2 * s)} ${n(y)}Z`, circ(cx, y - 10 * s, 1.4 * s));
};

// The drawings. Each draws with M and F; landmarkPaths collects the result.
const LANDMARKS: Record<string, { name: string; draw: () => void }> = {
  athens: { name: "Parthenon", draw: () => {
    ground();
    M(rect(30, 268, 180, 6), rect(36, 262, 168, 6), rect(42, 256, 156, 6));
    spread(8, 52, 188).forEach((x) => column(x, 256, 166, 11, "d", 3, false));
    M(rect(42, 152, 156, 14)); F(hl(42, 198, 155.5));
    M(rect(42, 138, 156, 14));
    spread(15, 49.5, 190.5).forEach((x) => { F(box(x, 152, 5, 14), vl(x - 0.9, 150, 140), vl(x + 0.9, 150, 140)); });
    cornice(42, 198, 138, 4); F(spread(29, 40, 200).map((x) => vl(x, 138, 136.2)));
    M(line(38, 134.2, 120, 104, 202, 134.2), hl(38, 202, 134.2));
    F(line(50, 131.2, 120, 108.2, 190, 131.2), hl(50, 190, 131.2));
    F(`M115.5 104.5L120 96.5L124.5 104.5M117.6 100.6Q120 98.6 122.4 100.6`);
    sym((s) => F(line(120 + s * 82, 134.2, 120 + s * 84, 128.5, 120 + s * 79, 132.8)));
    statue(120, 131, 13); sym((s) => { statue(120 + s * 14, 131, 11); statue(120 + s * 30, 131, 8); statue(120 + s * 44, 131, 5.5); });
  } },
  berlin: { name: "Brandenburg Gate", draw: () => {
    ground();
    M(rect(28, 266, 184, 8)); F(hl(30, 210, 268.5));
    [44, 72, 100, 140, 168, 196].forEach((x) => column(x, 266, 172, 10, "d", 3));
    M(rect(36, 160, 168, 12)); F(hl(36, 204, 164));
    M(rect(36, 146, 168, 14));
    spread(23, 40, 200).forEach((x) => F(box(x, 160, 4, 14), vl(x, 158, 148)));
    cornice(36, 204, 146, 4);
    M(rect(42, 121, 156, 25)); F(rect(52, 125, 136, 17), rect(54, 127, 132, 13));
    sym((s) => F(box(120 + s * 50, 140, 26, 10), box(120 + s * 50, 139, 23, 7)));
    cornice(42, 198, 121, 2.5);
    M(rect(82, 108, 76, 13)); F(rect(86, 111, 68, 8)); M(hl(80, 160, 108));
    // Quadriga: four horses abreast under Victoria with her standard.
    [-25, -9, 9, 25].forEach((dx) => {
      const x = 120 + dx, t = dx < 0 ? -1 : 1, lean = Math.abs(dx) > 20 ? t * 1.6 : t * 0.6;
      M(`M${x - 5} 108V99Q${x - 5.5} 94 ${x - 3 + lean} 91L${x - 2.6 + lean} 85Q${x + lean} 80.5 ${x + 2.6 + lean} 85L${x + 3 + lean} 91Q${x + 5.5} 94 ${x + 5} 99V108`);
      F(vl(x, 108, 99), line(x - 1.6 + lean, 84, x - 1 + lean, 80.6, x - 0.2 + lean, 82.8), line(x + 1.6 + lean, 84, x + 1 + lean, 80.6, x + 0.2 + lean, 82.8), hl(x - 3.4 + lean, x + 3.4 + lean, 91.5));
    });
    M(`M108 98Q120 94 132 98`); F(`M110 98V93Q120 90 130 93V98`);
    F(`M115 90L116.5 74Q120 71.5 123.5 74L125 90`, circ(120, 69.5, 2.4));
    sym((s) => F(`M${120 + s * 3} 75Q${120 + s * 12} 66 ${120 + s * 15} 58Q${120 + s * 12} 70 ${120 + s * 5} 79`));
    M(vl(129, 90, 44)); F(line(124, 73, 129, 66), circ(129, 50, 4), circ(129, 50, 2.6), hl(126.4, 131.6, 50), vl(129, 47.4, 52.6));
    F(`M125 44Q129 40 133 44M129 44V41.5`);
  } },
  milan: { name: "Duomo", draw: () => {
    ground();
    const roofY = (x: number) => { const d = Math.abs(x - 120); return d <= 20 ? 122 + d * 1.3 : 148 + (d - 20) * 0.53; };
    const seg = (a: number, b: number) => (a < 120 && b > 120 ? line(a, roofY(a), 120, 122, b, roofY(b)) : line(a, roofY(a), b, roofY(b)));
    [[44, 66], [74, 96], [104, 136], [144, 166], [174, 196]].forEach(([a, b]) => { M(seg(a, b)); F(a < 120 && b > 120 ? line(a, roofY(a) + 3.5, 120, 125.5, b, roofY(b) + 3.5) : line(a, roofY(a) + 3, b, roofY(b) + 3)); });
    // Buttresses rising into pinnacles, with statue niches up their faces.
    [[40, 32], [70, 34], [100, 38]].forEach(([dx, h]) => sym((s) => {
      const x = s < 0 ? dx : 240 - dx, top = roofY(x) - 12;
      M(vl(x - 4, G, top), vl(x + 4, G, top)); pinnacle(x, top, 8, h);
      for (let y = 262; y > top + 14; y -= 19) F(lancetP(x, y, 4, 10), hl(x - 4, x + 4, y + 2));
    }));
    // Portals with pediments, then rectangular and gothic windows, bay by bay.
    door(120, G, 22, 48, "r", 2); F(line(106, 224, 120, 214, 134, 224), hl(106, 134, 224));
    winR(120, 204, 12, 18, { head: true }); winL(120, 178, 16, 34);
    sym((s) => {
      door(120 + s * 35, G, 13, 34, "r", 1); F(line(120 + s * 35 - 8, 238, 120 + s * 35, 232, 120 + s * 35 + 8, 238), hl(120 + s * 35 - 8, 120 + s * 35 + 8, 238));
      door(120 + s * 65, G, 11, 30, "r", 1); F(line(120 + s * 65 - 7, 242, 120 + s * 65, 237, 120 + s * 65 + 7, 242), hl(120 + s * 65 - 7, 120 + s * 65 + 7, 242));
      winR(120 + s * 35, 214, 9, 14, { head: true }); winL(120 + s * 35, 190, 10, 20);
      winR(120 + s * 65, 220, 8, 12, { head: true }); winL(120 + s * 65, 200, 8, 14);
      F(hl(120 + s * 26, 120 + s * 44, 226), hl(120 + s * 56, 120 + s * 74, 230));
    });
    F(hl(104, 136, 210));
    // Crossing spire with the Madonnina, rising behind the central gable.
    sym((s) => M(vl(120 + s * 6.5, roofY(113.5), 100)));
    F(lancetP(116.5, 120, 3.4, 12), lancetP(123.5, 120, 3.4, 12));
    M(hl(110.5, 129.5, 100)); F(hl(112, 128, 102));
    pinnacle(111.5, 100, 3, 16); pinnacle(128.5, 100, 3, 16);
    spire(120, 100, 12, 50, 3); statue(120, 50, 12);
  } },
  rome: { name: "Colosseum", draw: () => {
    ground();
    // Elevation of a curved wall: bays narrow and storeys shrink towards the edges, as on the real ellipse.
    const R = 106, nb = 10, th = spread(nb + 1, -1.1, 1.1), xs = (t: number) => 120 + R * Math.sin(t);
    const Y = (t: number, y: number) => G - (G - y) * (1 - 0.15 * (1 - Math.cos(t)));
    const curve = (ta: number, tb: number, y: number, move = true) => (move ? "M" : "L") + range(17).map((i) => { const t = ta + ((tb - ta) * i) / 16; return `${n(xs(t))} ${n(Y(t, y))}`; }).join("L");
    const L = [274, 224, 182, 142, 102], top = [102, 102, 102, 102, 102, 102, 142, 142, 182, 224];
    // Silhouette, broken away in steps on the right.
    const step = (i: number, y0: number, y1: number) => `L${n(xs(th[i]))} ${n(Y(th[i], y0 + (y1 - y0) * 0.45))}L${n(xs(th[i]) + 3)} ${n(Y(th[i], y1))}`;
    M(`M${n(xs(th[0]))} ${G}` + curve(th[0], th[6], 102, false) + step(6, 102, 142) + curve(th[6] + 0.03, th[8], 142, false) + step(8, 142, 182) + curve(th[8] + 0.03, th[9], 182, false) + step(9, 182, 224) + curve(th[9] + 0.03, th[10], 224, false) + `V${G}`);
    [[224, 10], [182, 9], [142, 8]].forEach(([y, e]) => { M(curve(th[0], th[e], y)); F(curve(th[0], th[e], y + 3.5), curve(th[0], th[e], y + 6.5)); });
    F(curve(th[0], th[6], 105.5), curve(th[0], th[6], 108));
    range(nb).forEach((b) => {
      const tm = (th[b] + th[b + 1]) / 2, c = xs(tm), bw = xs(th[b + 1]) - xs(th[b]), k = Math.cos(tm), s = 1 - 0.15 * (1 - k);
      range(4).forEach((lv) => {
        const yb = L[lv], yt = L[lv + 1];
        if (yt < top[b]) return;
        if (lv === 3) {
          if (b % 2 === 0) winR(c, Y(tm, 130), bw * 0.28, 9 * s, { bars: false, tr: 0, sill: false });
          sym((d) => F(box(c + d * bw * 0.24, Y(tm, 111), 1.4 * k + 0.6, 2.4)));
          return;
        }
        const base = Y(tm, lv ? yb - 5 : yb), h = (yb - yt - (lv ? 13 : 9)) * s, w = bw * 0.58;
        F(archP(c, base, w, h), archP(c - (c - 120) * 0.03, base, w - 2.6 * k, h - 1.8, true));
        if (lv) F(curve(th[b] + 0.01, th[b + 1] - 0.01, yb - 5));
      });
    });
    th.forEach((t, i) => {
      const x = xs(t), k = Math.cos(t), pw = 4.2 * k + 0.6;
      [[274, 224], [224, 182], [182, 142], [142, 108]].forEach(([yb, yt], lv) => {
        if (top[Math.max(0, i - 1)] > yt && top[Math.min(nb - 1, i)] > yt) return;
        if (i === 0 || i === nb || (lv && (top[i] > yt || top[i - 1] > yt) && i > 0 && i < nb && top[i] !== top[i - 1])) return;
        const y0 = Y(t, yb), y1 = Y(t, yt + (lv === 3 ? 0 : 7));
        F(vl(x - pw / 2, y0, y1), vl(x + pw / 2, y0, y1), hl(x - pw / 2 - 0.8, x + pw / 2 + 0.8, y1));
      });
    });
    // Inner ring showing through where the outer wall has fallen.
    const ti = th[8] + 0.02, te = th[10] - 0.1;
    F(curve(ti, te, 150) + `L${n(xs(te))} ${n(Y(te, 224))}`, curve(ti, te, 154));
    [[th[8], th[9], 182, 26], [th[9], te, 224, 30], [th[9], te, 190, 26]].forEach(([a, b, yb, h]) => { const t = (a + b) / 2; F(archP(xs(t), Y(t, yb), (xs(b) - xs(a)) * 0.5, h)); });
  } },
  florence: { name: "Duomo and Campanile", draw: () => {
    ground();
    // Nave in green and white marble panels.
    M(`M38 ${G}V210H166V${G}`); cornice(38, 166, 210, 2.5);
    spread(9, 38, 166).forEach((x) => F(vl(x, G, 212)));
    spread(8, 46, 158).forEach((c, i) => { F(box(c, 268, 11, 20), box(c, 268, 8, 17)); if (i !== 3 && i !== 4) winL(c, 240, 7, 22, { sill: false }); });
    F(hl(38, 166, 242), hl(38, 166, 216));
    door(102, G, 16, 30, "a", 2);
    sym((s) => { const c = 102 + s * 44; M(domeP(c, 210, 14, 14)); F(ribs(c, 210, 14, 14, [-0.5, 0, 0.5]), circ(c, 194.5, 1.4)); });
    // Drum with oculi.
    M(`M74 210V172M130 172V210`); F(vl(88, 206, 176), vl(116, 206, 176), hl(74, 130, 206), hl(74, 130, 177));
    M(circ(102, 191, 8)); F(circ(102, 191, 6), box(102, 202, 22, 22)); sym((s) => F(ell(102 + s * 21, 191, 2.6, 6.5), ell(102 + s * 21, 191, 1.6, 5)));
    cornice(74, 130, 172, 2);
    // Brunelleschi's dome: pointed, eight white ribs, lantern and golden ball.
    M(symC(102, -30, 170, [[-30, 128, -15, 104, 0, 92]]));
    F(vl(100.8, 170, 93.5), vl(103.2, 170, 93.5));
    sym((s) => F(symC(102, s * 19, 170, [[s * 19, 132, s * 9.6, 106, 0, 92]]).split("C").slice(0, 2).join("C"), symC(102, s * 21, 170, [[s * 21, 132, s * 10.6, 105, 0, 92]]).split("C").slice(0, 2).join("C")));
    sym((s) => F(circ(102 + s * 10, 150, 1.4), circ(102 + s * 25, 160, 1.1)));
    F(`M73 165Q102 162 131 165`);
    M(rect(95, 88, 14, 4)); M(vl(97, 88, 68), vl(107, 88, 68)); F(archP(102, 84, 4, 12), vl(99.3, 86, 72), vl(104.7, 86, 72));
    sym((s) => F(`M${102 + s * 5} 70Q${102 + s * 9} 72 ${102 + s * 9} 77Q${102 + s * 9} 84 ${102 + s * 5} 88`));
    M(hl(95, 109, 68)); M(line(96, 68, 102, 54, 108, 68)); F(vl(102, 68, 56)); M(circ(102, 50.5, 3.4)); cross(102, 47, 2.6);
    // Giotto's campanile.
    const cx = 188;
    M(vl(174, G, 90), vl(202, G, 90)); [238, 206, 172, 136].forEach((y) => M(hl(174, 202, y)));
    F(vl(177, G, 92), vl(199, G, 92));
    [258, 244].forEach((y) => F(box(cx, y + 9, 18, 11), `M${cx - 5} ${y + 3.5}L${cx - 2.5} ${y}H${cx + 2.5}L${cx + 5} ${y + 3.5}L${cx + 2.5} ${y + 7}H${cx - 2.5}Z`));
    spread(4, 181, 195).forEach((x) => F(lancetP(x, 232, 4, 18), hl(x - 2, x + 2, 226)));
    F(hl(177, 199, 212)); winL(cx, 202, 14, 26); winL(cx, 168, 14, 26); winL(cx, 132, 18, 36);
    M(rect(170, 84, 36, 6)); F(hl(172, 204, 86.5)); spread(7, 177, 199).forEach((x) => F(archP(x, 95.5, 3, 4, true)));
  } },
  london: { name: "Elizabeth Tower", draw: () => {
    ground();
    // Palace of Westminster wings either side.
    sym((s) => {
      const x0 = s < 0 ? 24 : 139, x1 = s < 0 ? 101 : 216, outer = s < 0 ? x0 : x1;
      M(vl(outer, G, 218), hl(x0, x1, 218)); F(hl(x0, x1, 221.5)); crenels(x0 + 1, x1 - 1, 218, 2.4, 2.8, true);
      const div = spread(5, x0, x1);
      div.forEach((x, i) => { if ((s < 0 && i === 4) || (s > 0 && i === 0)) return; F(vl(x + (i === 0 ? 2 : i === 4 ? -2 : 0), G, 221.5)); pinnacle(x + (i === 0 ? 2 : i === 4 ? -2 : 0), 218, 3.6, 16); });
      range(4).forEach((i) => { const c = (div[i] + div[i + 1]) / 2; winL(c, 262, 9, 20); winL(c, 236, 9, 10, { lights: 1 }); F(hl(div[i] + 2, div[i + 1] - 2, 245)); });
    });
    // Tower shaft with perpendicular panelling.
    M(vl(101, G, 160), vl(139, G, 160)); F(vl(104.5, G, 162), vl(135.5, G, 162));
    door(120, G, 16, 32, "l", 2);
    [234, 220, 206, 192, 178].forEach((y) => { F(hl(104.5, 135.5, y + 2)); [111.5, 120, 128.5].forEach((x) => F(lancetP(x, y, 5.6, 11))); });
    F(hl(104.5, 135.5, 166));
    // Clock stage.
    M(rect(97, 108, 46, 52)); F(rect(99.5, 110.5, 41, 47)); cornice(97, 143, 160, 2); cornice(97, 143, 108, 2.5);
    F(rect(102, 115, 36, 38)); clock(120, 134, 15);
    [[104.5, 117.5], [135.5, 117.5], [104.5, 150.5], [135.5, 150.5]].forEach(([x, y]) => F(circ(x, y, 1.6)));
    F(hl(102, 138, 156));
    // Belfry, corner pinnacles and the iron spire with lucarnes.
    M(vl(101, 108, 98), vl(139, 108, 98)); spread(8, 104, 136).forEach((x) => F(archP(x, 106.5, 3.4, 6.5)));
    M(hl(99, 141, 98)); M(vl(103, 98, 76), vl(137, 98, 76));
    [110.5, 120, 129.5].forEach((x) => { F(lancetP(x, 95, 7.5, 16), lancetP(x, 95, 5, 13.5)); [84, 87.5, 91].forEach((y) => F(hl(x - 2.5, x + 2.5, y))); });
    sym((s) => pinnacle(120 + s * 19, 98, 4.4, 30));
    M(hl(101, 139, 76), line(103, 76, 114, 42), line(137, 76, 126, 42));
    [[66, [112.6, 120, 127.4], 4.6], [52, [116.4, 123.6], 3.6]].forEach(([y, xs, w]) => (xs as number[]).forEach((x) => F(`M${x - (w as number) / 2} ${y}V${(y as number) - 4.5}L${x} ${(y as number) - 7.5}L${x + (w as number) / 2} ${(y as number) - 4.5}V${y}Z`)));
    M(rect(113, 40, 14, 2.4)); M(vl(114.5, 40, 30), vl(125.5, 40, 30)); F(archP(117.5, 38, 2.4, 6), archP(122.5, 38, 2.4, 6)); M(hl(113, 127, 30));
    spire(120, 30, 11, 18, 1); F(vl(120, 12, 6), hl(117.6, 122.4, 9), circ(120, 5, 1));
  } },
  venice: { name: "Santa Maria della Salute", draw: () => {
    ground(); water(3);
    M(rect(38, 268, 164, 6), rect(46, 262, 148, 6));
    // Octagon with the triumphal-arch portal.
    M(`M50 262V206H90M150 206H190V262`); sym((s) => { M(hl(120 + s * 30, 120 + s * 73, 206)); F(hl(120 + s * 30, 120 + s * 71.5, 207.8)); });
    sym((s) => {
      [42, 70].forEach((d) => F(vl(120 + s * d - 2.5, 262, 209), vl(120 + s * d + 2.5, 262, 209)));
      winA(120 + s * 56, 250, 11, 28, { key: true }); F(archP(120 + s * 56, 220, 8, 10, true)); statue(120 + s * 56, 219, 10);
    });
    M(rect(90, 196, 60, 6)); F(hl(91, 149, 199));
    [97, 105, 135, 143].forEach((x) => column(x, 262, 202, 5, "c", 1));
    door(120, 262, 20, 46, "a", 2);
    M(line(88, 196, 120, 178, 152, 196)); F(line(95, 193.6, 120, 181.5, 145, 193.6), hl(95, 145, 193.6), circ(120, 188.5, 2.4));
    statue(120, 178, 10); statue(89, 196, 8); statue(151, 196, 8);
    // Volutes round the drum.
    M(`M66 206V182H112.9M127.1 182H174V206`); F(`M68.5 202V184.5H108.4M131.6 184.5H171.5V202`);
    sym((s) => {
      const x = (v: number) => n(120 + s * v);
      M(`M${x(32)} 144C${x(44)} 146 ${x(52)} 154 ${x(52)} 166C${x(52)} 175 ${x(45)} 180 ${x(39)} 177C${x(34)} 174 ${x(35)} 167 ${x(40)} 167C${x(44)} 167 ${x(45)} 172 ${x(42)} 173`);
      F(`M${x(32)} 150C${x(40)} 152 ${x(45.5)} 158 ${x(45.5)} 166`, circ(120 + s * 40.5, 171.5, 1.2));
      statue(120 + s * 35, 144, 9); statue(120 + s * 50, 182, 8);
    });
    // Drum and dome.
    M(`M88 182V138M152 138V182`); F(hl(88, 152, 178));
    [[120, 10, 24], [103, 7, 20], [137, 7, 20]].forEach(([x, w, h]) => winA(x, 174, w, h));
    sym((s) => F(vl(120 + s * 11, 178, 141), vl(120 + s * 29, 178, 141)));
    cornice(88, 152, 138, 3);
    M(domeP(120, 135, 34, 60, 0.56)); F(hl(86, 154, 135));
    F(ribs(120, 135, 34, 60, [-0.92, -0.71, -0.38, 0, 0.38, 0.71, 0.92], 0.56));
    M(rect(111, 71, 18, 4)); M(vl(112.5, 71, 54), vl(127.5, 71, 54)); winA(120, 68, 5, 12, { sill: false }); F(vl(115, 69, 57), vl(125, 69, 57));
    sym((s) => F(`M${120 + s * 7.5} 56Q${120 + s * 12} 58 ${120 + s * 12} 62Q${120 + s * 12} 68 ${120 + s * 7.5} 71`));
    cornice(112.5, 127.5, 54, 2); M(domeP(120, 54, 9, 10)); F(ribs(120, 54, 9, 10, [-0.5, 0, 0.5]));
    knob(120, 44, 1.6, 2); statue(120, 38.8, 11);
  } },
  paris: { name: "Eiffel Tower", draw: () => {
    ground();
    const q = (a: number[], c: number[], b: number[], t: number) => [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1]];
    /** One latticed leg section between an outer and inner edge (quadratic curves), mirrored. */
    const truss = (o: number[][], i: number[][], k: number) => sym((s) => {
      const X = (p: number[]) => [120 + s * (120 - p[0]), p[1]];
      const O = o.map(X), I = i.map(X);
      M(`M${n(O[0][0])} ${n(O[0][1])}Q${n(O[1][0])} ${n(O[1][1])} ${n(O[2][0])} ${n(O[2][1])}`, `M${n(I[0][0])} ${n(I[0][1])}Q${n(I[1][0])} ${n(I[1][1])} ${n(I[2][0])} ${n(I[2][1])}`);
      const pts = range(k + 1).map((j) => [q(O[0], O[1], O[2], j / k), q(I[0], I[1], I[2], j / k)]);
      pts.forEach(([a, b], j) => { if (j && j < k) F(line(a[0], a[1], b[0], b[1])); if (j) { const [pa, pb] = pts[j - 1]; F(line(pa[0], pa[1], b[0], b[1]), line(pb[0], pb[1], a[0], a[1])); } });
    });
    truss([[52, 274], [72, 228], [87, 198]], [[84, 274], [92, 236], [100, 198]], 6);
    M(`M84 274C86 242 102 228 120 228C138 228 154 242 156 274`); F(`M88 274C90 246 104 233 120 233C136 233 150 246 152 274`);
    M(rect(80, 190, 80, 8)); F(hl(82, 158, 192.5)); spread(15, 83.5, 156.5).forEach((x) => F(archP(x, 197, 3.2, 3.6)));
    truss([[89, 190], [96, 164], [104, 142]], [[104, 190], [109, 164], [114, 142]], 5);
    M(`M104 190Q120 172 136 190`);
    M(rect(100, 136, 40, 6)); F(hl(102, 138, 138.5)); spread(9, 103.5, 136.5).forEach((x) => F(vl(x, 139, 142)));
    truss([[105, 136], [111, 100], [115.5, 72]], [[113, 136], [116, 104], [118.4, 72]], 9);
    M(rect(112, 68, 16, 4)); F(rect(113, 66, 14, 2));
    M(rect(114.5, 56, 11, 10)); F(vl(117.5, 64, 58), vl(122.5, 64, 58), hl(114.5, 125.5, 60));
    M(line(114, 56, 120, 50, 126, 56)); M(vl(120, 50, 22)); F(box(120, 46, 3.4, 6), box(120, 38, 2.4, 5), hl(117.6, 122.4, 30), vl(120, 22, 16));
  } },
  barcelona: { name: "Sagrada Família", draw: () => {
    ground();
    /** Gaudí's parabolic bell tower: outline, louvred openings and the mosaic pinnacle. */
    const tower = (cx: number, yb: number, w: number, top: number, slitsFrom = yb - 6) => {
      const c1y = top + (yb - top) * 0.45, hw = (y: number) => { let best = w / 2, d = 1e9; for (let i = 0; i <= 60; i++) { const t = i / 60, py = (1 - t) ** 3 * yb + 3 * (1 - t) ** 2 * t * c1y + 3 * (1 - t) * t * t * (top + 12) + t ** 3 * top, px = (1 - t) ** 3 * (w / 2) + 3 * (1 - t) ** 2 * t * (w / 2) + 3 * (1 - t) * t * t * (w * 0.12); if (Math.abs(py - y) < d) { d = Math.abs(py - y); best = px; } } return best; };
      M(symC(cx, -w / 2, yb, [[-w / 2, c1y, -w * 0.12, top + 12, 0, top]]));
      for (let y = slitsFrom; y > top + 16; y -= 9) { const h = hw(y); F(archP(cx, y, Math.min(3, h * 0.4), 6)); if (h > 7) sym((s) => F(archP(cx + s * h * 0.55, y - 2, 1.8, 5))); }
      [0.3, 0.62].forEach((f) => { const y = yb - (yb - top) * f, h = hw(y); F(hl(cx - h, cx + h, y), hl(cx - h * 0.98, cx + h * 0.98, y + 2)); });
      M(vl(cx, top, top - 3), ell(cx, top - 10, 3.6, 7)); F(ell(cx, top - 10, 1.6, 7), hl(cx - 3.6, cx + 3.6, top - 10));
      F(vl(cx, top - 17, top - 24), hl(cx - 3.4, cx + 3.4, top - 20.5), circ(cx, top - 25.2, 1.2), circ(cx - 4.6, top - 20.5, 1.2), circ(cx + 4.6, top - 20.5, 1.2));
    };
    // Tower of Jesus Christ behind, with its cross.
    tower(120, 200, 26, 34, 150);
    // Nativity façade: wall, three parabolic portals and the cypress.
    M(`M38 ${G}V200H54M74 200H80M104 200H136M160 200H166M186 200H202V${G}`); F(hl(38, 202, 203.5), hl(38, 202, 214));
    spread(27, 41, 199).forEach((x) => F(archP(x, 213, 3.4, 7)));
    M(paraP(120, G, 36, 54, true)); F(paraP(120, G, 30, 48.5, true), paraP(120, G, 24, 43, true), vl(120, G, 246), hl(111, 129, 256));
    rose(120, 226, 6, 10);
    sym((s) => {
      const c = 120 + s * 46; M(paraP(c, G, 24, 42, true)); F(paraP(c, G, 19, 37.5, true), paraP(c, G, 14, 33, true), vl(c, G, 254)); M(circ(c, 222, 4.4)); F(circ(c, 222, 3), circ(c, 222, 1));
      [29, 63].forEach((d) => F(vl(120 + s * d - 1.6, G, 214), vl(120 + s * d + 1.6, G, 214), circ(120 + s * d, 222, 1.6)));
    });
    // Four bell towers, the middle pair taller.
    tower(64, 200, 20, 92); tower(176, 200, 20, 92); tower(92, 200, 24, 64); tower(148, 200, 24, 64);
  } },
  amsterdam: { name: "Canal houses", draw: () => {
    ground(); water(3);
    const house = (x0: number, x1: number, eave: number, door: -1 | 0 | 1) => {
      const cx = (x0 + x1) / 2, w = x1 - x0, ww = w >= 38 ? 10 : 8.5, off = w * 0.23;
      M(vl(x0, G, eave), vl(x1, G, eave)); cornice(x0 + 1, x1 - 1, 244, 1); F(hl(x0, x1, 248));
      for (let yb = 236; yb - 16 > eave + 3; yb -= 24) sym((s) => winR(cx + s * off, yb, ww, 16));
      if (door) { const dx = cx + door * off; M(box(dx, G, ww, 24)); F(box(dx, G, ww - 2.6, 17), vl(dx, G, 257), hl(dx - ww / 2, dx + ww / 2, 254), `M${n(dx - 2.6)} 253A2.6 2.6 0 0 1 ${n(dx + 2.6)} 253`, hl(dx - ww / 2 - 2, dx + ww / 2 + 2, 271), hl(dx - ww / 2 - 1, dx + ww / 2 + 1, 268)); winR(cx - door * off, 262, ww, 14); }
      else { M(box(cx, G, 11, 26)); F(box(cx, G, 8, 18), vl(cx, G, 256), hl(cx - 5.5, cx + 5.5, 254), `M${n(cx - 3)} 253A3 3 0 0 1 ${n(cx + 3)} 253`, hl(cx - 7.5, cx + 7.5, 271), hl(cx - 6.5, cx + 6.5, 268)); sym((s) => winR(cx + s * 12.5, 262, 7, 14)); }
      return cx;
    };
    const step = (x0: number, x1: number, eave: number, d: -1 | 1) => {
      const cx = house(x0, x1, eave, d), hw = (x1 - x0) / 2;
      let p = `M${x0} ${eave}`, q = "";
      range(4).forEach((i) => { const y = eave - (i + 1) * 12, x = hw - i * 3; p += `V${y}H${n(cx - x + 3)}`; q = `H${n(cx + x)}V${y + 12}` + q; F(hl(cx - x - 0.8, cx - x + 3.8, y + 1.6), hl(cx + x - 3.8, cx + x + 0.8, y + 1.6)); });
      M(p.replace(/H[^V]*$/, "") + q.replace(/^H[^V]*/, `H${n(cx + hw - 9)}`));
      winR(cx, eave - 6, 9, 14); winR(cx, eave - 26, 6, 9, { tr: 0 }); knob(cx, eave - 48, 1.2, 2.5); F(hl(cx - 2.4, cx + 2.4, eave - 39), vl(cx, eave - 39, eave - 37));
    };
    const neck = (x0: number, x1: number, eave: number, d: -1 | 1) => {
      const cx = house(x0, x1, eave, d), h = (x1 - x0) / 2;
      M(`M${x0} ${eave}V${eave - 8}C${x0} ${eave - 15} ${n(cx - h + 5)} ${eave - 18} ${n(cx - 9)} ${eave - 18}V${eave - 40}H${n(cx - 11)}L${n(cx)} ${eave - 50}L${n(cx + 11)} ${eave - 40}H${n(cx + 9)}V${eave - 18}C${n(cx + h - 5)} ${eave - 18} ${x1} ${eave - 15} ${x1} ${eave - 8}V${eave}`);
      sym((s) => F(`M${n(cx + s * (h - 2))} ${eave - 6}C${n(cx + s * (h - 2))} ${eave - 11} ${n(cx + s * (h - 6))} ${eave - 14} ${n(cx + s * 9)} ${eave - 14.5}`, circ(cx + s * (h - 4.5), eave - 4.5, 1.4)));
      F(line(cx - 7.6, eave - 41.8, cx, eave - 47.4, cx + 7.6, eave - 41.8), hl(cx - 7.6, cx + 7.6, eave - 41.8), circ(cx, eave - 44.3, 1.2));
      winR(cx, eave - 21, 10, 14);
      F(hl(cx - 2.6, cx + 2.6, eave - 38), vl(cx, eave - 38, eave - 36));
    };
    // Bell gable in the middle, the tallest house.
    house(102, 138, 134, 0);
    M(symC(120, -18, 134, [[-18, 126, -14, 122, -11, 117], [-8, 112, -14, 102, -10, 96], [-7, 91, -4, 88, 0, 87]]), vl(102, 134, 134));
    F(symC(120, -14, 131, [[-14, 126, -11, 122, -8, 117], [-5, 112, -11, 102, -7, 96], [-5, 92, -3, 90.4, 0, 90]]));
    M(box(120, 87, 9, 3)); knob(120, 84, 1.3, 2);
    winR(120, 128, 10, 16); winA(120, 107, 6, 10, { bars: false });
    step(30, 64, 160, -1); neck(64, 102, 146, -1); neck(138, 176, 146, 1); step(176, 210, 160, 1);
  } },
  prague: { name: "Týn Church", draw: () => {
    ground();
    // Týn school in front, with its arcade.
    M(`M50 ${G}V214H190V${G}`); cornice(50, 190, 214, 2.5); F(hl(50, 190, 240));
    spread(6, 64, 176).forEach((x) => { F(archP(x, G, 15, 28), archP(x, G, 12, 26.5, true)); F(vl(x - 11.2, G, 242), vl(x + 11.2, G, 242)); });
    spread(7, 62, 178).forEach((x) => winR(x, 232, 7, 11, { tr: 0 }));
    // Nave gable with the Madonna.
    M(line(98, 184, 120, 152, 142, 184)); F(line(102, 184, 120, 157.5, 138, 184));
    M(circ(120, 175, 7)); F(circ(120, 175, 5.6)); statue(120, 180, 9);
    sym((s) => { pinnacle(120 + s * 11, 168, 2.6, 12, false); });
    pinnacle(120, 152, 3, 16); F(hl(98, 142, 200), lancetP(108, 212, 6, 10), lancetP(132, 212, 6, 10), lancetP(120, 212, 6, 10));
    // Twin towers, each with four corner turrets and a central spire tipped in gold.
    [82, 158].forEach((cx) => {
      M(vl(cx - 16, 214, 150), vl(cx + 16, 214, 150)); F(vl(cx - 13, 214, 152), vl(cx + 13, 214, 152));
      winL(cx, 206, 11, 26); winL(cx, 174, 9, 18, { lights: 1 }); F(hl(cx - 13, cx + 13, 184));
      cornice(cx - 16, cx + 16, 150, 2); spread(7, cx - 12, cx + 12).forEach((x) => F(archP(x, 149, 2.6, 4.4, true))); M(hl(cx - 17, cx + 17, 144));
      spire(cx, 144, 18, 102, 4); F(circ(cx, 39.6, 2.2), vl(cx, 37.4, 33));
      sym((s) => { pinnacle(cx + s * 13.5, 144, 5, 50); F(circ(cx + s * 13.5, 92.6, 1.8)); });
      sym((s) => { M(line(cx + s * 4, 112, cx + s * 6, 106, cx + s * 6, 98, cx + s * 7.3, 86)); F(circ(cx + s * 7.3, 84.6, 1.4)); });
    });
  } },
  budapest: { name: "Hungarian Parliament", draw: () => {
    ground(); water(3);
    // Long river front with lancet windows and a fringe of pinnacles.
    sym((s) => {
      const X = (v: number) => 120 + s * v;
      M(hl(X(30), X(70), 214)); F(hl(X(30), X(70), 217), hl(X(30), X(70), 244));
      spread(5, 35, 65).forEach((v) => { winL(X(v), 266, 5, 16, { sill: false }); winL(X(v), 240, 5, 16, { sill: false }); });
      spread(4, 30, 70).forEach((v) => pinnacle(X(v), 214, 2.4, 12, false));
      // End pavilions with steep roofs.
      M(vl(X(94), G, 196), vl(X(70), G, 196), hl(X(70), X(94), 196)); F(hl(X(70), X(94), 199));
      M(line(X(71), 196, X(78), 164, X(86), 164, X(93), 196)); F(line(X(74), 196, X(79.5), 171), line(X(90), 196, X(84.5), 171), vl(X(82), 196, 168), hl(X(76.6), X(87.4), 172));
      pinnacle(X(94), 196, 3, 20); pinnacle(X(70), 196, 3, 20); knob(X(82), 164, 1.3, 6);
      [76, 88].forEach((v) => { winL(X(v), 266, 6, 20); winL(X(v), 236, 6, 20); });
      // Central block, flanked by slim towers.
      M(vl(X(30), G, 186)); F(vl(X(26), G, 188));
      pinnacle(X(28), 186, 5, 50);
    });
    M(hl(90, 150, 186)); F(hl(90, 150, 189));
    spread(5, 98, 142).forEach((x) => { winL(x, 266, 7, 26); winL(x, 230, 6, 24); });
    // Dome on its drum, lantern and spire.
    M(vl(100, 186, 154), vl(140, 186, 154)); spread(4, 106, 134).forEach((x) => winL(x, 180, 5.4, 20, { sill: false })); cornice(100, 140, 154, 2);
    pinnacle(100, 154, 3, 16); pinnacle(140, 154, 3, 16);
    M(domeP(120, 152, 19, 34, 0.62)); F(ribs(120, 152, 19, 34, [-0.66, -0.33, 0, 0.33, 0.66], 0.62));
    M(vl(115, 118, 104), vl(125, 118, 104), hl(113.5, 126.5, 104)); F(archP(118, 116, 2.2, 9), archP(122, 116, 2.2, 9));
    spire(120, 104, 11, 50, 3); knob(120, 54, 1.4, 4);
  } },
  vienna: { name: "St Stephen's Cathedral", draw: () => {
    ground();
    // Nave with its zigzag tiled roof.
    const xl = (y: number) => 92 + ((186 - y) * 20) / 70, xr = (y: number) => 214 - ((186 - y) * 18) / 70;
    M(line(90, 186, 112, 116, 196, 116, 216, 186), hl(88, 218, 186)); F(hl(90, 216, 189));
    for (let y = 172; y > 120; y -= 8) {
      const a = xl(y - 4) + 2, b = xr(y - 4) - 2, k = Math.floor((b - a) / 6);
      F("M" + range(k + 1).map((i) => `${n(a + i * 6)} ${n(y - (i % 2 ? 6 : 0))}`).join("L"));
    }
    spread(6, 94, 212).forEach((x, i) => { M(vl(x - 2.5, G, 189), vl(x + 2.5, G, 189)); F(hl(x - 2.5, x + 2.5, 230), hl(x - 2.5, x + 2.5, 252)); if (i && i < 5) pinnacle(x, 186, 3.2, 14); });
    spread(5, 94, 212).slice(0, 5).forEach((_, i, a) => { const c = 94 + 23.6 * (i + 0.5); winL(c, 262, 13, 56); F(line(c - 9, 198, c, 186, c + 9, 198)); });
    // The south tower, tapering in stages to its needle spire.
    M(vl(38, G, 206), vl(82, G, 206)); F(vl(42, G, 208), vl(78, G, 208)); door(60, G, 18, 34, "l", 2); winL(60, 228, 14, 36);
    cornice(38, 82, 206, 1.5); pinnacle(41, 206, 4.4, 26); pinnacle(79, 206, 4.4, 26);
    M(vl(45, 206, 152), vl(75, 206, 152)); F(vl(48, 206, 154), vl(72, 206, 154)); winL(60, 196, 13, 36); F(line(51, 166, 60, 152, 69, 166));
    cornice(45, 75, 152, 1.5); pinnacle(47.5, 152, 3.6, 24); pinnacle(72.5, 152, 3.6, 24);
    M(vl(50, 152, 110), vl(70, 152, 110)); winL(60, 144, 10, 28); F(line(51, 118, 60, 102, 69, 118));
    pinnacle(51.5, 110, 3, 18); pinnacle(68.5, 110, 3, 18);
    spire(60, 110, 20, 96, 6); F(vl(60, 14, 8), hl(57.5, 62.5, 10));
  } },
  lisbon: { name: "Belém Tower", draw: () => {
    ground(); water(3);
    const merlons = (x0: number, x1: number, y: number, k: number, w = 6.4) => spread(k, x0, x1).forEach((x) => { M(`M${n(x - w / 2)} ${y}V${y - 5}Q${n(x - w / 2)} ${y - 9} ${n(x)} ${y - 10.4}Q${n(x + w / 2)} ${y - 9} ${n(x + w / 2)} ${y - 5}V${y}`); F(vl(x, y - 2.4, y - 7.6), hl(x - 1.6, x + 1.6, y - 5.6)); });
    const garita = (cx: number, y: number) => { M(rect(cx - 4.5, y - 12, 9, 12)); F(`M${cx - 4.5} ${y}L${cx - 1.6} ${y + 7}H${cx + 1.6}L${cx + 4.5} ${y}`, archP(cx, y - 2.5, 2.4, 6.5), hl(cx - 5.2, cx + 5.2, y - 12)); M(domeP(cx, y - 12, 5, 9, 0.6)); F(ribs(cx, y - 12, 5, 9, [-0.45, 0, 0.45], 0.6)); knob(cx, y - 21, 1, 2.4); };
    // Bastion on the river with cannon ports and shield merlons.
    M(`M34 ${G}V226H206V${G}`); F(hl(34, 206, 230), hl(34, 206, 262));
    spread(8, 46, 194).forEach((x) => F(archP(x, 256, 6, 9), archP(x, 256, 3.6, 7.8, true)));
    merlons(44, 196, 226, 12); garita(34, 226); garita(206, 226);
    // Tower: rope mouldings, loggia, royal balcony, terrace and top turret.
    M(vl(84, 226, 112), vl(156, 226, 112));
    const rope = (y: number) => { F(hl(84, 156, y), hl(84, 156, y + 2.6)); for (let x = 86; x < 155; x += 3) F(line(x, y + 2.6, x + 2, y)); };
    rope(200); rope(144);
    winA(120, 222, 7, 14, { bars: false });
    balustrade(92, 148, 196, 6); spread(6, 96, 144).forEach((x) => F(archP(x, 190, 7, 17), archP(x, 190, 4.6, 15.8, true)));
    M(hl(88, 152, 172)); F(hl(90, 150, 174.5));
    winA(120, 160, 11, 22, { key: true }); F(rect(112, 160.6, 16, 2.6)); winA(100, 162, 7, 14); winA(140, 162, 7, 14);
    F(`M114 124V131Q114 136 120 138Q126 136 126 131V124Z`, vl(120, 126, 135), hl(116, 124, 129.5), circ(120, 118, 3.4), ell(120, 118, 3.4, 1.2));
    winA(100, 136, 6, 14); winA(140, 136, 6, 14);
    cornice(84, 156, 112, 2); merlons(90, 150, 112, 8, 5.6); garita(84, 112); garita(156, 112);
    M(vl(106, 112, 84), vl(134, 112, 84)); winA(113, 106, 5, 12, { sill: false }); winA(127, 106, 5, 12, { sill: false }); M(hl(104, 136, 84)); merlons(108, 132, 84, 4, 5);
  } },
  antwerp: { name: "Cathedral of Our Lady", draw: () => {
    ground();
    // Central gable: portal and great window.
    M(vl(90, G, 182), vl(150, G, 182)); gable(90, 150, 182, 148);
    door(120, G, 24, 46, "l", 3); winL(120, 222, 24, 50); pinnacle(120, 148, 3, 16); F(hl(90, 150, 226));
    // North tower, rising in openwork stages to the spire.
    const base = (cx: number) => { M(vl(cx - 20, G, 182), vl(cx + 20, G, 182)); F(vl(cx - 16, G, 184), vl(cx + 16, G, 184), hl(cx - 16, cx + 16, 236)); winL(cx, 264, 12, 24); winL(cx, 226, 13, 38); cornice(cx - 20, cx + 20, 182, 2); pinnacle(cx - 18, 182, 4.4, 24); pinnacle(cx + 18, 182, 4.4, 24); };
    base(70); base(170);
    M(vl(55, 182, 132), vl(85, 182, 132)); winL(70, 176, 14, 40); cornice(55, 85, 132, 1.5); pinnacle(57, 132, 3.6, 22); pinnacle(83, 132, 3.6, 22);
    M(vl(60, 132, 98), vl(80, 132, 98)); winL(65.5, 126, 6, 26, { sill: false }); winL(74.5, 126, 6, 26, { sill: false }); cornice(60, 80, 98, 1.2); pinnacle(61.5, 98, 3, 18); pinnacle(78.5, 98, 3, 18);
    M(vl(63, 98, 74), vl(77, 98, 74)); winL(70, 94, 7, 18, { sill: false, lights: 1 }); M(hl(61.5, 78.5, 74));
    M(domeP(70, 74, 7, 9, 0.6)); M(vl(66.5, 66, 58), vl(73.5, 66, 58)); F(archP(70, 64, 2.6, 5)); M(hl(65, 75, 58)); M(domeP(70, 58, 5, 6, 0.6));
    spire(70, 52.5, 5, 32, 2, false); cross(70, 20.5, 2.4);
    // South tower, left unfinished under a small cap.
    M(vl(155, 182, 142), vl(185, 182, 142)); winL(170, 176, 14, 30); cornice(155, 185, 142, 1.5); pinnacle(157, 142, 3.6, 20); pinnacle(183, 142, 3.6, 20);
    M(domeP(170, 141, 12, 16, 0.5)); F(ribs(170, 141, 12, 16, [-0.5, 0, 0.5], 0.5)); M(box(170, 125, 5, 7)); knob(170, 118, 1.3, 3);
  } },
  brussels: { name: "Atomium", draw: () => {
    ground();
    const R = 17, S: Record<string, number[]> = { t: [120, 46], ul: [62, 102], ur: [178, 102], c: [120, 150], ll: [62, 198], lr: [178, 198], b: [120, 238] };
    // Legs and pavilions first, so the spheres sit on top.
    sym((s) => { const x = 120 + s * 58; M(line(x - 5, 213, x - 12, G), line(x + 5, 213, x + 12, G)); F(line(x - 2, 214, x - 6, G), line(x + 2, 214, x + 6, G), hl(x - 9, x + 9, 248)); });
    M(vl(114, 254, G), vl(126, 254, G)); F(vl(117, 255, G), vl(123, 255, G));
    M(rect(98, 262, 44, 12)); F(rect(100, 264, 40, 10)); spread(5, 104, 136).forEach((x) => F(vl(x, 264, G)));
    [["t", "ul"], ["t", "ur"], ["t", "c"], ["ul", "ll"], ["ur", "lr"], ["ul", "c"], ["ur", "c"], ["ll", "c"], ["lr", "c"], ["ll", "b"], ["lr", "b"], ["c", "b"]].forEach(([a, b]) => {
      const [x1, y1] = S[a], [x2, y2] = S[b], d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d, px = -uy * 3.4, py = ux * 3.4, r = R - 0.6;
      sym((s) => M(line(x1 + ux * r + s * px, y1 + uy * r + s * py, x2 - ux * r + s * px, y2 - uy * r + s * py)));
      F(line(x1 + ux * (r + 3), y1 + uy * (r + 3), x2 - ux * (r + 3), y2 - uy * (r + 3)));
    });
    Object.values(S).forEach(([x, y]) => {
      M(circ(x, y, R));
      F(`M${x - R} ${y}A${R} ${R * 0.3} 0 0 0 ${x + R} ${y}`, `M${n(x - R * 0.87)} ${y - R / 2}A${n(R * 0.87)} ${R * 0.24} 0 0 0 ${n(x + R * 0.87)} ${y - R / 2}`, `M${n(x - R * 0.87)} ${y + R / 2}A${n(R * 0.87)} ${R * 0.24} 0 0 0 ${n(x + R * 0.87)} ${y + R / 2}`, `M${x} ${y - R}A${R * 0.4} ${R} 0 0 0 ${x} ${y + R}`);
    });
    F(hl(108, 132, 40), hl(110, 130, 37));
  } },
  bucharest: { name: "Palace of the Parliament", draw: () => {
    ground();
    const tier = (x0: number, yb: number, yt: number) => { M(vl(x0, yb, yt), vl(240 - x0, yb, yt)); cornice(x0, 240 - x0, yt, 2); };
    tier(26, G, 218);
    sym((s) => spread(5, 34, 82).forEach((v) => { const x = s < 0 ? v : 240 - v; winA(x, 262, 7, 22, { key: true }); winR(x, 234, 7, 10); }));
    spread(6, 96, 144).forEach((x) => column(x, G, 230, 5, "c", 1));
    M(rect(90, 224, 60, 6)); balustrade(90, 150, 224, 5); F(hl(26, 90, 244), hl(150, 214, 244));
    tier(36, 218, 190); spread(14, 44, 196).forEach((x) => winR(x, 210, 5.6, 12, { tr: 0 }));
    tier(48, 190, 166); spread(12, 56, 184).forEach((x) => winA(x, 184, 5, 13, { bars: false }));
    tier(64, 166, 146); spread(9, 72, 168).forEach((x) => winR(x, 160, 5, 9, { tr: 0, bars: false }));
    tier(82, 146, 126); spread(8, 88, 152).forEach((x) => column(x, 146, 128, 3.6, "i", 0, false));
    tier(98, 126, 106); [108, 120, 132].forEach((x) => winA(x, 122, 7, 13));
    M(rect(110, 98, 20, 8)); F(rect(112, 100, 16, 4)); M(vl(120, 98, 70)); F(`M120 72H134L131 76.5L134 81H120`, vl(124.6, 72, 81), vl(129.3, 72, 81)); knob(120, 70, 1.2, 1.4);
  } },
  copenhagen: { name: "Church of Our Saviour", draw: () => {
    ground();
    sym((s) => {
      const X = (v: number) => 120 + s * v;
      M(vl(X(82), G, 214), line(X(84), 214, X(68), 190, X(22), 190)); M(hl(X(84), X(22), 214)); F(hl(X(82), X(22), 217));
      [66, 42].forEach((v) => { winA(X(v), 262, 10, 32, { key: true }); F(circ(X(v), 222, 3), circ(X(v), 222, 1.8)); });
      F(vl(X(54), G, 217));
    });
    // Brick tower with clock and balustrade.
    M(vl(98, G, 120), vl(142, G, 120)); F(vl(101.5, G, 122), vl(138.5, G, 122));
    [230, 186, 150].forEach((y) => { M(hl(98, 142, y)); F(hl(98, 142, y + 2)); });
    door(120, G, 16, 32, "a", 2); winA(120, 224, 10, 28, { key: true }); clock(120, 168, 10);
    winA(112, 144, 6, 18); winA(128, 144, 6, 18);
    cornice(98, 142, 125, 2); balustrade(97, 143, 125, 5);
    // Octagon and the corkscrew spire with its outside stair.
    M(vl(104, 120, 100), vl(136, 120, 100)); spread(4, 108.5, 131.5).forEach((x) => F(archP(x, 116, 4, 12))); M(hl(102, 138, 100));
    M(line(102, 100, 120, 28, 138, 100));
    const pts = range(241).map((i) => { const t = i / 240, a = 2 * Math.PI * 4 * t - Math.PI / 2, r = 18.5 * (1 - t) + 0.4; return { x: 120 + r * Math.sin(a), y: 99 - 68 * t, front: Math.cos(a) > -0.15, d: 4.4 * (1 - t) + 1.4, t }; });
    let up = "", lo = "";
    pts.forEach((p, i) => { if (!p.front) return; const mv = !i || !pts[i - 1].front; up += `${mv ? "M" : "L"}${n(p.x)} ${n(p.y)}`; lo += `${mv ? "M" : "L"}${n(p.x)} ${n(p.y + p.d)}`; if (i % 4 === 0) F(vl(p.x, p.y, p.y - 2.8 * (1 - p.t) - 0.8)); });
    M(up, lo);
    M(circ(120, 26.4, 3.6)); F(hl(116.4, 123.6, 26.4)); statue(120, 22.8, 9); F(`M122 16V9.5H127L125.6 11.5L127 13.5H122`);
  } },
  ghent: { name: "Three towers", draw: () => {
    ground();
    // St Nicholas' Church.
    M(vl(42, G, 164), vl(74, G, 164)); F(vl(45, G, 166), vl(71, G, 166), hl(45, 71, 224)); door(58, G, 13, 24, "l", 2); winL(58, 214, 11, 34); winL(58, 180, 9, 10, { lights: 1 });
    cornice(42, 74, 164, 1.5); pinnacle(43.5, 164, 4.4, 30); pinnacle(72.5, 164, 4.4, 30);
    M(vl(51, 164, 146), vl(65, 164, 146)); F(archP(58, 160, 4, 10)); M(hl(49.5, 66.5, 146), line(50, 146, 58, 122, 66, 146)); knob(58, 122, 1.2, 4);
    // The Belfry with its gilded dragon.
    M(vl(104, G, 150), vl(136, G, 150)); F(vl(107.5, G, 152), vl(132.5, G, 152), hl(107.5, 132.5, 226), hl(107.5, 132.5, 186));
    door(120, G, 14, 28, "a", 2); winL(120, 220, 11, 30); winL(120, 182, 11, 28); clock(120, 166, 6.4);
    cornice(104, 136, 150, 2); crenels(104, 136, 150, 3, 3.2, true);
    pinnacle(104, 147, 5, 32); pinnacle(136, 147, 5, 32);
    M(vl(110, 147, 120), vl(130, 147, 120)); spread(3, 114, 126).forEach((x) => F(lancetP(x, 143, 4, 16))); M(hl(108, 132, 120));
    spire(120, 120, 22, 62, 4); F(vl(120, 58, 52), `M112 50Q117 45 123 48L128 45.5L126.4 49.6Q121 52 112 50ZM117.5 47.6L119 42L121.4 47.2`);
    // St Bavo's Cathedral.
    M(vl(164, G, 150), vl(206, G, 150)); F(vl(168, G, 152), vl(202, G, 152), hl(168, 202, 222)); door(185, G, 16, 30, "l", 2); winL(185, 214, 13, 40); winL(185, 172, 13, 18, { lights: 1 });
    cornice(164, 206, 150, 2); balustrade(166, 204, 150, 4);
    pinnacle(165.5, 146, 5, 34); pinnacle(204.5, 146, 5, 34); pinnacle(178, 146, 3, 18); pinnacle(192, 146, 3, 18);
  } },
  haarlem: { name: "De Adriaan windmill", draw: () => {
    ground(); water(3);
    M(vl(74, G, 226), vl(166, G, 226)); F(hl(74, 166, 252)); door(120, G, 14, 26, "a", 2); winA(94, 264, 9, 18); winA(146, 264, 9, 18);
    // Stage (gallery) round the mill.
    M(hl(48, 192, 226)); F(hl(48, 192, 229), hl(50, 190, 217)); spread(19, 50, 190).forEach((x) => F(vl(x, 226, 217)));
    sym((s) => F(line(120 + s * 70, 229, 120 + s * 46, 246)));
    // Tapering octagonal body, thatched boards.
    M(line(80, 226, 98, 124), line(160, 226, 142, 124));
    [-0.62, -0.25, 0.25, 0.62].forEach((f) => F(line(120 + f * 40, 217, 120 + f * 22, 126)));
    winA(120, 206, 7, 14); winA(120, 166, 6, 12);
    // Cap and sails.
    M(hl(94, 146, 124)); M(domeP(120, 124, 24, 22, 0.7)); F(hl(97, 143, 120));
    const hx = 120, hy = 112;
    [45, 135, 225, 315].forEach((deg) => {
      const a = (deg * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), px = -uy, py = ux;
      const P = (l: number, w: number) => [hx + ux * l + px * w, hy + uy * l + py * w];
      const L = (l0: number, w0: number, l1: number, w1: number) => { const [a1, b1] = P(l0, w0), [a2, b2] = P(l1, w1); return line(a1, b1, a2, b2); };
      M(L(5, 0, 84, 0), L(20, 11, 84, 11), L(84, 0, 84, 11)); F(L(20, 0, 20, 11), L(20, 5.5, 84, 5.5));
      for (let l = 26; l < 84; l += 6) F(L(l, 0, l, 11));
    });
    M(circ(hx, hy, 5)); F(circ(hx, hy, 2.4));
  } },
  helsinki: { name: "Helsinki Cathedral", draw: () => {
    ground();
    // The great stair.
    range(7).forEach((i) => (i ? F : M)(hl(30 + i * 5, 210 - i * 5, G - i * 6)));
    M(line(30, G, 60, 238), line(210, G, 180, 238), hl(60, 180, 238));
    // Body, corner towers and portico.
    M(vl(52, 238, 172), vl(188, 238, 172)); sym((s) => winA(120 + s * 56, 228, 8, 24, { key: true }));
    sym((s) => { const x = 120 + s * 60; M(vl(x - 11, 172, 146), vl(x + 11, 172, 146)); winA(x, 166, 6, 14); cornice(x - 11, x + 11, 146, 1.5); M(domeP(x, 146, 11, 16)); F(ribs(x, 146, 11, 16, [-0.5, 0, 0.5])); knob(x, 130, 1.2, 2.4); cross(x, 126, 2.2); });
    cornice(52, 188, 172, 2);
    spread(6, 84, 156).forEach((x) => column(x, 238, 180, 7, "c", 2));
    M(rect(76, 172, 88, 8)); F(hl(76, 164, 175));
    M(line(72, 172, 120, 148, 168, 172)); F(line(80, 169.4, 120, 152, 160, 169.4), hl(80, 160, 169.4));
    statue(120, 148, 12); statue(76, 172, 10); statue(164, 172, 10);
    // Drum with columns, dome and lantern.
    sym((s) => M(vl(120 + s * 30, 163, 116)));
    spread(8, 93, 147).forEach((x) => F(vl(x - 1, 152, 121), vl(x + 1, 152, 121)));
    [107, 133].forEach((x) => winA(x, 146, 5, 18, { sill: false })); winA(120, 146, 5, 18, { sill: false });
    cornice(90, 150, 116, 2.5);
    M(domeP(120, 113, 30, 40, 0.58)); F(hl(88, 152, 113), ribs(120, 113, 30, 40, [-0.7, -0.38, 0, 0.38, 0.7], 0.58));
    M(vl(113, 73, 62), vl(127, 73, 62)); F(archP(116.5, 71, 2.4, 6), archP(123.5, 71, 2.4, 6)); cornice(113, 127, 62, 1.5);
    M(domeP(120, 62, 7, 8)); knob(120, 54, 1.1, 2); cross(120, 50, 2.6);
  } },
  madrid: { name: "Puerta de Alcalá", draw: () => {
    ground();
    M(`M26 ${G}V160H214V${G}`); F(hl(26, 214, 266));
    // Three arches and two square gates.
    M(archP(120, G, 26, 70, true)); F(archP(120, G, 21.6, 67.8, true));
    F(`M118.4 202.4L119 206.6H121L121.6 202.4Z`, hl(104, 136, 230));
    sym((s) => {
      const c = 120 + s * 36; M(archP(c, G, 22, 60, true)); F(archP(c, G, 18, 58, true), `M${c - 1.4} 212.4L${c - 0.9} 216.6H${c + 0.9}L${c + 1.4} 212.4Z`, hl(c - 11, c - 9, 236 + 0), hl(c + 9, c + 11, 236));
      const g = 120 + s * 76; M(`M${g - 8} ${G}V228H${g + 8}V${G}`); F(`M${g - 6} ${G}V230H${g + 6}V${G}`, rect(g - 10, 222, 20, 4), box(g, 214, 14, 20), ell(g, 204, 3.4, 5));
      for (let y = 266; y > 180; y -= 7) F(hl(120 + s * 89, 120 + s * 94, y));
    });
    [66, 102, 138, 174].forEach((x) => column(x, G, 176, 7, "i", 2));
    // Entablature, attic, pediment and royal arms.
    F(hl(26, 214, 176), hl(26, 214, 170)); cornice(26, 214, 160, 3); dentils(26, 214, 162);
    M(`M86 160V128H154V160`); F(rect(92, 136, 56, 18), hl(98, 142, 142), hl(102, 138, 148));
    M(line(82, 128, 120, 106, 158, 128), hl(82, 158, 128)); F(line(91, 125.5, 120, 109.4, 149, 125.5), hl(91, 149, 125.5));
    F(`M115 112.4V119Q115 123 120 124.6Q125 123 125 119V112.4Z`, `M115 112.4L116.2 109.4L118 111L120 108.6L122 111L123.8 109.4L125 112.4`);
    knob(120, 106, 1.4, 3);
    sym((s) => { [66, 102].forEach((v) => statue(120 + s * (120 - v), 160, v === 66 ? 18 : 14)); const u = 120 + s * 90; F(`M${u - 3} 160V158H${u + 3}V160M${u - 2} 158Q${u - 5} 152 ${u} 148Q${u + 5} 152 ${u + 2} 158`, vl(u, 148, 145)); });
  } },
  "aix-en-provence": { name: "Montagne Sainte-Victoire", draw: () => {
    ground();
    // The ridge Cézanne painted: a sheer western prow, the Croix de Provence, and a long crest to the east.
    M(`M24 210C40 200 56 186 70 166C82 148 92 128 100 114C104 108 108 106 112 108C122 116 128 112 136 118C146 126 156 124 166 134C178 146 196 150 216 156`);
    F(`M72 170C82 156 90 142 98 128`, `M84 178C94 160 102 140 108 124`, `M98 182C108 164 114 146 120 128`, `M118 182C124 166 130 150 138 136`, `M140 178C146 164 152 152 160 144`, `M164 172C170 162 178 156 188 154`);
    F(`M52 200C80 190 110 184 140 180C170 176 196 172 216 172`, `M24 222C60 214 100 206 140 204C170 202 196 202 216 204`);
    cross(108, 106, 2.4);
    // Provençal farmhouse among cypresses and an umbrella pine.
    F(`M24 240C64 230 110 232 150 236C180 238 200 234 216 230`, `M24 254C70 248 120 250 216 246`);
    M(`M92 ${G}V242H148V${G}`, line(87, 243, 120, 228, 153, 243)); F(line(92, 240.4, 120, 231.6, 148, 240.4), hl(92, 148, 246));
    for (let x = 96; x < 146; x += 4) { const top = 228 + Math.abs(120 - x) * (15 / 33) + 3.4; F(vl(x, 242, top)); }
    door(120, G, 10, 18, "a", 1);
    [102, 138].forEach((x) => { winR(x, 266, 6, 10, { tr: 0 }); F(box(x - 5, 266, 3.4, 10), box(x + 5, 266, 3.4, 10)); winR(x, 256, 5, 6, { tr: 0, sill: false, bars: false }); });
    const cypress = (x: number, h: number) => { M(`M${x} ${G}V${G - 4}C${x - 6} ${G - 10} ${x - 6.5} ${G - h * 0.55} ${x} ${G - h}C${x + 6.5} ${G - h * 0.55} ${x + 6} ${G - 10} ${x} ${G - 4}`); F(`M${x} ${G - 6}C${x - 2} ${G - h * 0.4} ${x - 1} ${G - h * 0.75} ${x} ${G - h + 6}`); };
    cypress(50, 56); cypress(64, 44); cypress(77, 32);
    M(`M188 ${G}C188 262 186 250 190 238`, `M166 236C168 226 182 221 194 223C206 219 218 226 214 234C206 240 178 240 166 236Z`); F(`M174 232C186 228 200 228 208 232`, `M189 248L180 238M190 242L198 236`);
  } },
  dublin: { name: "Ha'penny Bridge", draw: () => {
    ground(); water(3);
    const qy = (x: number, a: number, c: number) => { const t = (x - 34) / 172; return (1 - t) ** 2 * a + 2 * t * (1 - t) * c + t * t * a; };
    const deck = (x: number) => qy(x, 236, 172), rail = (x: number) => qy(x, 222, 158), soffit = (x: number) => qy(x, 250, 194);
    // Georgian quayside behind.
    const tops = [124, 116, 128, 118, 124, 114];
    tops.forEach((t, i) => {
      const x0 = 24 + i * 32, x1 = x0 + 32, cx = x0 + 16;
      M(hl(x0, x1, t)); if (i) M(vl(x0, Math.max(t, tops[i - 1]), Math.min(rail(x0), 300) - 1)); else M(vl(x0, t, 274));
      F(hl(x0, x1, t + 3)); M(rect(cx + 6, t - 7, 5, 7));
      [t + 10, t + 28].forEach((yb) => [-7, 7].forEach((d) => { const x = cx + d; if (yb + 14 < rail(x) - 3 && [74, 120, 166].every((l) => Math.abs(l - x) > 10 || yb + 12 < rail(l) - 38)) winR(x, yb + 12, 6, 12); }));
    });
    M(vl(216, 114, 232));
    // Quay walls.
    M(rect(24, 232, 14, 42), rect(202, 232, 14, 42)); ashlar(24, 38, 232, 274, 7, 7); ashlar(202, 216, 232, 274, 7, 7);
    // Cast-iron arch with rings in the spandrels and lattice railing.
    M(`M34 236Q120 172 206 236`, `M34 250Q120 194 206 250`, `M34 222Q120 158 206 222`); F(`M34 239Q120 175 206 239`, `M36 226Q120 162 204 226`);
    for (let x = 46; x < 196; x += 11) { const g = soffit(x) - deck(x) - 3; if (g > 3.4) F(circ(x, deck(x) + 3 + g / 2, Math.min(4.4, g / 2 - 0.6))); }
    const posts = spread(25, 36, 204);
    posts.forEach((x, i) => { F(line(x, deck(x), x, rail(x) + 4)); if (i) { const p = posts[i - 1]; F(line(p, deck(p), x, rail(x) + 4), line(p, rail(p) + 4, x, deck(x))); } });
    [74, 120, 166].forEach((x) => { const y = rail(x); M(vl(x, y, y - 26)); F(`M${x - 7} ${y}Q${x - 7} ${y - 20} ${x} ${y - 24}Q${x + 7} ${y - 20} ${x + 7} ${y}`); F(box(x, y - 26, 4.4, 6), line(x - 3, y - 32, x, y - 35, x + 3, y - 32), hl(x - 3, x + 3, y - 32)); knob(x, y - 35, 0.9, 1.4); });
  } },
  malmo: { name: "Turning Torso", draw: () => {
    ground();
    // Nine stacked cubes twisting a quarter turn. Read from the top down: one windowed face beside the wide,
    // braced steel spine; lower down a second windowed face turns into view on the left while the spine
    // turns away, until the bottom cubes show two windowed faces. Edges peak at the corner nearest the viewer.
    // Per cube, top to bottom: [left edge, first fold, spine edge, right edge].
    const K = [[96, 96, 116.4, 146], [96.7, 96.7, 117.5, 147.8], [97.5, 97.8, 119.3, 147.4], [97.8, 100, 123, 146], [97.1, 103.7, 128.6, 144.9], [97.1, 108.1, 133, 143.8], [97.1, 112.6, 136.7, 142.3], [96.7, 116.3, 140.4, 140.8], [96.7, 118.2, 140.4, 140.4]];
    const top = 30, base = 266, H = (base - top) / 9, gap = 2.2;
    const z = (x: number, l: number, r: number) => { const m = (l + r) / 2; return Math.max(0, 1 - Math.abs(x - m) / ((r - l) / 2)); };
    M(rect(90, base, 58, 8)); F(hl(92, 146, 269)); spread(6, 96, 142).forEach((x) => F(vl(x, 269, G)));
    K.forEach((k, i) => {
      const nxt = K[i + 1] ?? k, yt = top + i * H + gap / 2, yb = top + (i + 1) * H - gap / 2;
      const bot = k.map((v, j) => v + (nxt[j] - v) * 0.6);
      // Edge point j (0..3) on the top (t = 0) or bottom (t = 1) of this cube.
      const pt = (j: number, t: number) => { const row = t ? bot : k, x = row[j]; return [x, (t ? yb : yt) - z(x, row[0], row[3]) * 2.6]; };
      const face = (a: number, b: number) => [pt(a, 0), pt(b, 0), pt(b, 1), pt(a, 1)];
      const at = (f: number[][], u: number, v: number) => { const tx = f[0][0] + (f[1][0] - f[0][0]) * u, ty = f[0][1] + (f[1][1] - f[0][1]) * u, bx = f[3][0] + (f[2][0] - f[3][0]) * u, by = f[3][1] + (f[2][1] - f[3][1]) * u; return [tx + (bx - tx) * v, ty + (by - ty) * v]; };
      const poly = (ps: number[][]) => "M" + ps.map((p) => `${n(p[0])} ${n(p[1])}`).join("L");
      M(poly([pt(0, 1), pt(0, 0), pt(1, 0), pt(2, 0), pt(3, 0), pt(3, 1), pt(2, 1), pt(1, 1)]) + "Z");
      [1, 2].forEach((j) => { if (k[j] - k[j - 1] > 0.5 && k[j + 1] - k[j] > 0.5) M(poly([pt(j, 0), pt(j, 1)])); });
      // Windows: a grid of small panes on each windowed face.
      [face(0, 1), face(1, 2)].forEach((f) => {
        const w = Math.min(f[1][0] - f[0][0], f[2][0] - f[3][0]);
        if (w < 2.6) return;
        const cols = Math.max(1, Math.round(w / 3.9)), rows = 5;
        range(rows).forEach((r) => range(cols).forEach((c) => { const p = at(f, (c + 0.5) / cols, (r + 0.5) / rows); F(rect(p[0] - Math.min(0.9, w / cols / 3.2), p[1] - 1.3, Math.min(1.8, w / cols / 1.6), 2.6)); }));
      });
      // The spine: diagonal steel bars across its face.
      const sp = face(2, 3);
      if (k[3] - k[2] > 1.5) [-1.05, -0.55, -0.05, 0.45, 0.95].forEach((a) => {
        const s = 1.1, u0 = Math.max(0, -a / s), u1 = Math.min(1, (1 - a) / s);
        if (u1 - u0 < 0.05) return;
        const p = at(sp, u0, a + s * u0), q = at(sp, u1, a + s * u1);
        M(line(p[0], p[1], q[0], q[1]));
      });
    });
  } },
  marseille: { name: "Notre-Dame de la Garde", draw: () => {
    ground();
    // Fortress walls on the hill.
    M(line(28, G, 44, 232), line(212, G, 196, 232), hl(44, 196, 232)); crenels(46, 194, 232, 4, 5);
    for (let y = 240; y < 272; y += 8) { const i = ((G - y) / 42) * 16; F(hl(28 + 16 - i + 0.5, 212 - 16 + i - 0.5, y)); }
    F(archP(120, G, 16, 24), archP(120, G, 12, 22, true));
    // Basilica body and side domes, in striped stone.
    M(vl(64, 228, 196), vl(176, 228, 196), hl(62, 178, 196)); [206, 212, 218].forEach((y) => F(hl(64, 104, y), hl(136, 176, y)));
    [76, 92, 148, 164].forEach((x) => winA(x, 226, 7, 18));
    sym((s) => { const x = 120 + s * 42; M(domeP(x, 196, 15, 18)); F(ribs(x, 196, 15, 18, [-0.5, 0, 0.5]), hl(x - 15, x + 15, 193)); cross(x, 178, 2.2); });
    // Bell tower, belfry and the gilded Virgin.
    M(vl(104, 232, 132), vl(136, 232, 132)); door(120, 232, 14, 24, "a", 1);
    [200, 196].forEach((y) => F(hl(104, 136, y))); winA(113.5, 190, 7, 20); winA(126.5, 190, 7, 20); F(archP(120, 192, 26, 26, true));
    M(hl(102, 138, 170)); F(hl(104, 136, 167)); balustrade(104, 136, 170, 4);
    winA(113, 162, 8, 26); winA(127, 162, 8, 26);
    cornice(104, 136, 132, 2); M(vl(109, 132, 104), vl(131, 132, 104)); spread(3, 113.5, 126.5).forEach((x) => F(archP(x, 128, 5, 18), archP(x, 128, 3.2, 16.4, true)));
    cornice(109, 131, 104, 2); M(vl(113, 104, 82), vl(127, 104, 82)); F(box(120, 100, 9, 14), circ(120, 93, 2)); cornice(113, 127, 82, 1.5);
    M(`M114 80L116.6 58Q117 52.6 120 52.6Q123 52.6 123.4 58L126 80Z`, circ(120, 49.4, 3)); F(circ(116.4, 58.8, 1.8), line(117.2, 72, 120, 62, 122.8, 72), `M115.4 47.4A5 5 0 0 1 124.6 47.4`);
  } },
  oslo: { name: "Oslo Opera House", draw: () => {
    ground(); water(3);
    // White marble roof sloping into the fjord, edged by its thick slab.
    M(`M24 272L112 206H216`, `M34 272L112 213.5H216`); F(`M30 272L112 210H216`);
    F(line(48, 266, 60, 257), line(66, 252, 78, 243), line(84, 239, 96, 230));
    // Angled glass foyer beneath the high end.
    M(line(108, G, 114, 213.5), vl(154, 213.5, G));
    for (let x = 119; x < 154; x += 5) F(vl(x, 213.5, G));
    F(hl(110, 154, 236), hl(112, 154, 256));
    // Fly tower in ribbed aluminium, with the stage volume beside it.
    M(`M136 206V112H190V206`); F(hl(136, 190, 115.5), hl(136, 190, 152), hl(136, 190, 176));
    for (let x = 139.5; x < 190; x += 3.6) F(vl(x, 118, 150), vl(x, 154, 174), vl(x, 178, 204));
    M(`M190 206V176H214V206`); F(hl(190, 214, 179.5), vl(202, 182, 204));
    M(vl(216, 206, G)); for (let y = 226; y < G; y += 16) F(hl(154, 216, y));
  } },
  rotterdam: { name: "Erasmus Bridge", draw: () => {
    ground(); water(3);
    // Deck with handrail.
    M(hl(24, 216, 214), hl(24, 216, 222)); F(hl(24, 216, 207), hl(24, 216, 217)); spread(33, 26, 214).forEach((x) => F(vl(x, 214, 207)));
    M(rect(84, 222, 18, 52), rect(194, 222, 12, 52)); F(rect(87, 225, 12, 46), hl(84, 102, 262));
    // The bent pylon, "the Swan".
    M(`M90 214L98 44H104L104 214`, line(88, 222, 84, 222)); F(line(95.6, 212, 101, 48));
    F(rect(97.6, 40, 6.4, 4));
    // Stays fanning out over the main span, back-stays to the shore.
    range(8).forEach((i) => { const y = 54 + i * 10, x = 100.4 + (104 - 100.4) * 0; F(line(103.6 - i * 0.1, y, 120 + i * 12, 207), line(103.8 - i * 0.1, y + 3, 122 + i * 12, 207)); });
    [[60, 30], [64, 44]].forEach(([y, x]) => { M(line(98.6, y, x, 207)); F(line(98.6, y + 4, x + 6, 207)); });
  } },
  stockholm: { name: "City Hall", draw: () => {
    ground(); water(3);
    // Long hall with its arcade on the water.
    M(`M28 ${G}V196H132`); cornice(28, 132, 196, 2);
    spread(6, 40, 120).forEach((x) => F(archP(x, G, 12, 26), archP(x, G, 9.4, 24.7, true)));
    F(hl(28, 132, 246)); [238, 216].forEach((y) => spread(10, 36, 124).forEach((x) => winR(x, y, 4.6, 10, { tr: 0, bars: false })));
    M(vl(32, 196, 166), vl(48, 196, 166)); winA(40, 190, 6, 16); cornice(32, 48, 166, 1.5); M(domeP(40, 166, 8, 12)); F(ribs(40, 166, 8, 12, [-0.5, 0, 0.5])); knob(40, 154, 1.2, 3);
    M(`M168 ${G}V214H212V${G}`); cornice(168, 212, 214, 1.5); spread(4, 176, 204).forEach((x) => { winR(x, 262, 6, 14); winR(x, 236, 6, 12); });
    // The tower: brick shaft, arched belfry windows, copper lantern and the three crowns.
    M(vl(132, G, 84), vl(168, G, 84)); F(vl(135.5, G, 86), vl(164.5, G, 86));
    door(150, G, 12, 24, "a", 2); [214, 186, 158, 130].forEach((y) => winR(150, y, 4.4, 12, { tr: 0, bars: false }));
    spread(3, 141, 159).forEach((x) => winA(x, 114, 5, 22, { sill: false }));
    cornice(132, 168, 84, 2); sym((s) => { const x = 150 + s * 18; M(domeP(x, 84, 4.6, 8)); knob(x, 76, 1, 2); });
    M(vl(138, 84, 64), vl(162, 84, 64)); spread(3, 143, 157).forEach((x) => F(archP(x, 80, 4.4, 13), archP(x, 80, 2.8, 11.6, true)));
    cornice(138, 162, 64, 1.5); M(domeP(150, 64, 12, 14, 0.6)); F(ribs(150, 64, 12, 14, [-0.5, 0, 0.5], 0.6));
    M(vl(146.5, 50, 41), vl(153.5, 50, 41)); F(archP(150, 48.5, 2.4, 5.5)); M(hl(145.5, 154.5, 41), line(146, 41, 150, 33, 154, 41)); F(vl(150, 33, 21));
    const crown = (x: number, y: number) => M(`M${x - 3} ${y}H${x + 3}V${y - 2.6}L${x + 1.5} ${y - 1.3}L${x} ${y - 3.4}L${x - 1.5} ${y - 1.3}L${x - 3} ${y - 2.6}Z`);
    crown(146, 26); crown(154, 26); crown(150, 20);
  } },
  zurich: { name: "Grossmünster", draw: () => {
    ground(); water(3);
    sym((s) => {
      const X = (v: number) => 120 + s * v;
      M(vl(X(84), G, 212), hl(X(84), X(45), 212)); M(line(X(86), 212, X(65.5), 192, X(45), 212)); F(line(X(81), 210, X(65.5), 195, X(50), 210));
      winA(X(72), 262, 7, 22); winA(X(58), 262, 7, 22); F(circ(X(65.5), 204, 2.2));
    });
    // West front between the towers.
    door(120, G, 16, 32, "a", 2); rose(120, 214, 7, 8); M(line(109, 186, 120, 170, 131, 186)); F(line(111, 186, 120, 173, 129, 186), hl(109, 131, 190));
    // Twin towers with clocks, belfries and their rounded caps.
    [92, 148].forEach((cx) => {
      M(vl(cx - 17, G, 96), vl(cx + 17, G, 96)); F(vl(cx - 14, G, 98), vl(cx + 14, G, 98));
      [236, 196, 152].forEach((y) => { M(hl(cx - 17, cx + 17, y)); spread(6, cx - 12, cx + 12).forEach((x) => F(archP(x, y + 4.5, 3.4, 4, true))); });
      winA(cx, 262, 6, 18); winA(cx, 228, 7, 22); clock(cx, 174, 9.5); winA(cx - 6.5, 144, 8, 32); winA(cx + 6.5, 144, 8, 32);
      cornice(cx - 17, cx + 17, 96, 2);
      M(vl(cx - 12, 96, 72), vl(cx + 12, 96, 72)); spread(3, cx - 6.5, cx + 6.5).forEach((x) => F(lancetP(x, 92, 4, 15)));
      spread(4, cx - 12, cx + 12).slice(0, 3).forEach((x) => F(line(x, 76, x + 4, 70, x + 8, 76))); M(hl(cx - 13, cx + 13, 72));
      M(symC(cx, -12, 72, [[-12, 58, -6, 46, 0, 40]])); F(symC(cx, -6, 72, [[-6, 58, -3, 47, 0, 41.5]]).split("C").slice(0, 2).join("C"), symC(cx, 6, 72, [[6, 58, 3, 47, 0, 41.5]]).split("C").slice(0, 2).join("C"), vl(cx, 72, 41));
      knob(cx, 40, 1.4, 4); F(vl(cx, 33, 28));
    });
  } },
};

export const landmarkPaths = (id: string) => {
  const l = LANDMARKS[id];
  if (!l) return null;
  out = { m: [], f: [] };
  l.draw();
  return [{ d: out.f.join(""), fine: true }, { d: out.m.join(""), fine: false }];
};

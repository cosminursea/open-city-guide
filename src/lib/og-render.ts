// Draws a share image with satori (layout to SVG), resvg (SVG to pixels) and sharp (a small
// JPEG: well under 200 KB even with a photo, which chat apps prefer). Build time only.
// The site sets type in the visitor's own Helvetica Neue, which can't be bundled; Inter at the
// same weight is the closest open-licence match. Colours follow the site: black, white, greys.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { OG_W, OG_H, type OgCard } from "./og";
import { imageFile } from "./images";
import { SITE } from "./settings";

const font = (f: string) => fs.readFileSync(path.resolve("node_modules/@fontsource/inter/files", f));
let fonts: { name: string; data: Buffer; weight: 400 | 500; style: "normal" }[] | null = null;
const loadFonts = () => (fonts ??= [
  { name: "Inter", data: font("inter-latin-500-normal.woff"), weight: 500, style: "normal" },
  { name: "Inter", data: font("inter-latin-ext-500-normal.woff"), weight: 500, style: "normal" },
  { name: "Inter", data: font("inter-latin-400-normal.woff"), weight: 400, style: "normal" },
  { name: "Inter", data: font("inter-latin-ext-400-normal.woff"), weight: 400, style: "normal" },
]);

// The photo, cropped to 1200×630, as a JPEG. Null if missing or unreadable.
async function cropped(src: string | null | undefined, quality: number) {
  const file = imageFile(src);
  if (!file || !fs.existsSync(file)) return null;
  try {
    return await sharp(file).rotate().resize(OG_W, OG_H, { fit: "cover", position: "attention" }).flatten({ background: "#fff" }).jpeg({ quality, mozjpeg: true }).toBuffer();
  } catch { return null; }
}

// The same, as a data URL satori can draw.
async function photoData(src?: string | null) {
  const buf = await cropped(src, 82);
  return buf ? `data:image/jpeg;base64,${buf.toString("base64")}` : null;
}

type El = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, ...children: (El | string | null)[]): El =>
  ({ type, props: { style, children: children.filter((c) => c !== null) } });

// Long names step down so they fit in two or three lines.
const nameSize = (n: string) => (n.length > 44 ? 64 : n.length > 30 ? 76 : n.length > 18 ? 88 : 104);

// Finished images are kept in node_modules/.astro/og (the folder Astro keeps its resized photos in, which
// Cloudflare Pages' build cache restores), so a deploy only redraws the cards whose text, photo or
// drawing code changed, not all of them. The key covers all three; delete the folder to redraw everything.
const CACHE = path.resolve("node_modules/.astro/og");
const sha = (b: crypto.BinaryLike) => crypto.createHash("sha1").update(b).digest("hex");
const codeHash = sha(["src/lib/og-render.ts", "src/lib/og.ts"].map((f) => fs.readFileSync(path.resolve(f), "utf8")).join("\0"));
// By content, not date: a fresh Git checkout gives every file a new modification time.
const stamps = new Map<string, string>();
const stamp = (src?: string | null) => {
  const f = imageFile(src);
  if (!f) return "-";
  if (!stamps.has(f)) { try { stamps.set(f, sha(fs.readFileSync(f))); } catch { stamps.set(f, "-"); } }
  return stamps.get(f)!;
};
const cacheKey = (card: OgCard) => sha(JSON.stringify([codeHash, SITE.name, card, stamp(card.image), stamp(card.photo)]));

export async function renderOg(card: OgCard) {
  const file = path.join(CACHE, `${cacheKey(card)}.jpg`);
  try { return fs.readFileSync(file); } catch {}
  const out = await draw(card);
  try { fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(file, out); } catch {}
  return out;
}

async function draw(card: OgCard) {
  // A share image picked in the editor wins; if its file is missing, the card is drawn as usual.
  const custom = await cropped(card.image, 84);
  if (custom) return custom;
  const photo = await photoData(card.photo);
  const fg = "#fff", muted = "rgba(255,255,255,.62)", fg2 = "rgba(255,255,255,.82)";
  const tree = h("div", { width: OG_W, height: OG_H, display: "flex", position: "relative", background: "#000", fontFamily: "Inter", color: fg },
    photo ? { type: "img", props: { src: photo, width: OG_W, height: OG_H, style: { position: "absolute", left: 0, top: 0, width: OG_W, height: OG_H, objectFit: "cover" } } } : null,
    // With a photo: a soft dark gradient at the bottom, so the white type reads on any picture.
    photo ? h("div", { display: "flex", position: "absolute", left: 0, top: 0, width: OG_W, height: OG_H, backgroundImage: "linear-gradient(to bottom, rgba(0,0,0,.5) 0%, rgba(0,0,0,0) 26%, rgba(0,0,0,0) 38%, rgba(0,0,0,.42) 62%, rgba(0,0,0,.82) 100%)" }) : null,
    h("div", { position: "absolute", left: 0, top: 0, width: OG_W, height: OG_H, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 64px" },
      h("div", { display: "flex", fontSize: 22, letterSpacing: "0.06em", textTransform: "uppercase", color: photo ? fg2 : muted, fontWeight: 400 }, card.label ?? ""),
      h("div", { display: "flex", flexDirection: "column" },
        h("div", { display: "flex", fontSize: nameSize(card.name), fontWeight: 500, lineHeight: 0.98, letterSpacing: "-0.04em", maxWidth: 1060 }, card.name),
        h("div", { display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 28, paddingTop: 22, borderTop: `1px solid ${photo ? "rgba(255,255,255,.4)" : "rgba(255,255,255,.2)"}` },
          h("div", { display: "flex", fontSize: 32, fontWeight: 400, letterSpacing: "-0.01em", color: fg2, maxWidth: 780 }, card.line),
          h("div", { display: "flex", fontSize: 26, fontWeight: 500, letterSpacing: "-0.01em", color: photo ? fg : muted }, SITE.name),
        ),
      ),
    ),
  );
  const svg = await satori(tree as never, { width: OG_W, height: OG_H, fonts: loadFonts() });
  const png = new Resvg(svg, { fitTo: { mode: "width", value: OG_W } }).render().asPng();
  return sharp(png).flatten({ background: "#000" }).jpeg({ quality: 86, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer();
}

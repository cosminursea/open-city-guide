// The logo as a square PNG (/logo.png, 512×512, and /apple-touch-icon.png, 180×180), made at build time
// from the logo set in Site settings. Link previews, search engines and phones' home screens want a raster
// logo of at least 100×100; the SVG in the menu is too small for them to judge. The dark artwork goes on
// white; with only the white artwork it goes on black; with no logo at all, the favicon is used.
import fs from "node:fs";
import sharp from "sharp";
import { SITE } from "./settings";

export const LOGO_PNG = "/logo.png";
export const LOGO_SIZE = 512;
export const TOUCH_ICON = "/apple-touch-icon.png";

// Where a logo path from the editor sits on disk: src/assets for uploads, public for older files.
const file = (src: string) => [`src/assets${src}`, `public${src}`].find((f) => src.startsWith("/") && fs.existsSync(f)) ?? null;

export async function logoPng(size: number) {
  const { image, imageLight } = SITE.logo;
  const dark = imageLight && file(imageLight);
  const light = !dark && image ? file(image) : null;
  const src = dark || light || "public/favicon.svg";
  const background = light ? "#000" : "#fff";
  // The favicon is already a filled square; a logo gets a margin so it isn't cropped by round masks.
  const inner = src === "public/favicon.svg" ? size : Math.round(size * 0.72);
  const art = await sharp(src, { density: 600 }).resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: art, gravity: "centre" }]).flatten({ background }).png({ compressionLevel: 9 }).toBuffer();
}

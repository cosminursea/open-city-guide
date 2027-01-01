// Photos live in src/assets/images/ so the build can resize them and serve AVIF and WebP.
// Content files keep the short path the editor writes ("/images/uploads/x.jpg"); this maps it to
// the file. Anything not found here (an old file still in public/, or a full https:// address) is
// shown as it is.
import type { ImageMetadata } from "astro";

const files = import.meta.glob<{ default: ImageMetadata }>("/src/assets/images/**/*.{jpg,jpeg,png,webp,avif,JPG,JPEG,PNG,WEBP}", { eager: true });
const byPath = new Map(Object.entries(files).map(([k, v]) => [k.replace(/^\/src\/assets/, ""), v.default]));

export const localImage = (src: string | null | undefined): ImageMetadata | null =>
  src ? byPath.get(src.split(/[?#]/)[0]) ?? null : null;

// Where the original file sits on disk, for the share-image renderer.
export const imageFile = (src: string | null | undefined) => {
  if (!src || /^https?:/.test(src)) return null;
  return localImage(src) ? `src/assets${src}` : `public${src}`;
};

// SVG files (the logo) are not resized, only given their built address.
const svgs = import.meta.glob<string>("/src/assets/images/**/*.svg", { eager: true, query: "?url", import: "default" });
const svgByPath = new Map(Object.entries(svgs).map(([k, v]) => [k.replace(/^\/src\/assets/, ""), v]));
export const assetUrl = (src: string | null | undefined) => (src ? svgByPath.get(src.split(/[?#]/)[0]) ?? src : "");

// A small optimised copy of a photo, for places that build their HTML in the browser (map popups).
import { getImage } from "astro:assets";
import { localImage } from "./images";

export async function thumbUrl(src: string | null | undefined, width = 480) {
  const img = localImage(src);
  if (!img) return src ?? null;
  return (await getImage({ src: img, width, format: "webp" })).src;
}

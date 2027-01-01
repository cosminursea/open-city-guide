// The site logo as a 512×512 PNG for link previews and search engines. See src/lib/logo.ts.
import type { APIRoute } from "astro";
import { logoPng, LOGO_SIZE } from "../lib/logo";

export const GET: APIRoute = async () =>
  new Response(new Uint8Array(await logoPng(LOGO_SIZE)), { headers: { "Content-Type": "image/png" } });

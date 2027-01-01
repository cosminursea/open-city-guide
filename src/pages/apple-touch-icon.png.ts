// The site logo as a 180×180 PNG for phones' home screens and link previews. See src/lib/logo.ts.
import type { APIRoute } from "astro";
import { logoPng } from "../lib/logo";

export const GET: APIRoute = async () =>
  new Response(new Uint8Array(await logoPng(180)), { headers: { "Content-Type": "image/png" } });

// /robots.txt, with the sitemap at the address set in Site settings.
import { SITE } from "../lib/settings";

export const GET = () => new Response(`User-agent: *
Allow: /

Sitemap: ${new URL("/sitemap-index.xml", SITE.url)}
`);

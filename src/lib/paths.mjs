// The shape of a shop's web address, shared by the build (astro.config.mjs) and the content schema
// (src/content.config.ts). The editor checks the same rule in public/admin/slugs.js.

// The last part of the address: lowercase letters and digits in words joined by single hyphens, e.g. "corner-books".
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// A whole shop address, "/city/slug/".
export const SHOP_PATH = /^\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/;

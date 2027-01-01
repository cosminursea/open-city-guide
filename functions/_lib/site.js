// The site's name for the server-side pages (password page, editor sign-in), read from the same file the
// editor changes, so it is only ever set in one place.
import site from "../../src/data/site.json" with { type: "json" };

export const SITE_NAME = String(site.name || "City guide");
// For putting the name into HTML written by hand.
export const SITE_NAME_HTML = SITE_NAME.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

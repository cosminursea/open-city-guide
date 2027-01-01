import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { glob } from "astro/loaders";
import { parsePostUrl } from "../functions/_lib/instagram.js";
import { SLUG, SHOP_PATH } from "./lib/paths.mjs";

// The browser editor (Decap CMS, at /admin/) saves empty fields as "" or leaves them out.
// `opt` treats both as "not set" (null), so optional fields never break the build.
const opt = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === "" || v === undefined ? null : v), schema.nullable());


// "10:00-19:30", or several ranges for a lunch closure ("10:00-13:00,14:00-19:00"), or empty / null when closed that day.
const day = opt(z.string().transform((v) => v.replace(/\s+/g, "")).pipe(
  z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}(,\d{2}:\d{2}-\d{2}:\d{2})*$/, "Use 10:00-19:30, or 10:00-13:00,14:00-19:00 for a lunch closure, or leave empty if closed"),
));

// Dated exceptions to the usual week: a summer break, Christmas, a renovation, or special hours on one day.
// "to" empty means the single day "from"; empty hours means closed. Entries with a date that can't be read
// are dropped rather than breaking the build. Used by shops and, for every shop in a city, by city guides.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const closures = z.preprocess(
  (v) => (Array.isArray(v) ? v.filter((c) => c && typeof c.from === "string" && DATE.test(c.from.trim().slice(0, 10))) : []),
  z.array(z.object({
    from: z.string().transform((v) => v.trim().slice(0, 10)),
    to: z.preprocess((v) => (typeof v === "string" && DATE.test(v.trim().slice(0, 10)) ? v.trim().slice(0, 10) : null), z.string().nullable()),
    hours: day,
    note: opt(z.string()),
  }).transform((c) => ({ ...c, to: c.to && c.to >= c.from ? c.to : c.from }))),
);

// Shop photos: a list of { image, post, username, date, credit, … }. Rows without a photo are dropped.
const photoList = (v: unknown) =>
  Array.isArray(v) ? v.filter((p) => p && typeof p === "object" && typeof p.image === "string" && p.image.trim()).map((p) => ({ ...p, image: p.image.trim() })) : [];
// A link to an Instagram post, written the one way the site links to it; anything else is dropped. The same
// rules as the server that reads the post (functions/_lib/instagram.js).
const instagramPost = (v: unknown) => (typeof v === "string" ? parsePostUrl(v)?.url ?? null : null);

// The page a photo came from when it isn't Instagram (the shop's website, a LinkedIn post): a web
// address, or nothing.
const webLink = (v: unknown) => {
  if (typeof v !== "string" || v.length > 2048) return null;
  try { const u = new URL(v.trim()); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.toString() : null; } catch { return null; }
};

const shops = defineCollection({
  // The id is always the file name. Astro's default would use a `slug` field instead, which would quietly
  // drop the shop from articles, saved lists and Editors' choices that refer to it by file name.
  loader: glob({ pattern: "*.json", base: "./src/content/shops", generateId: ({ entry }) => entry.replace(/\.json$/, "") }),
  schema: z.object({
    name: z.string(),
    published: z.boolean().default(true),
    // The last part of the shop's address, /city/<slug>/; empty means the file name. The file name stays the
    // shop's id everywhere else (saved lists, articles, city routes), so changing this only moves the page.
    // Anything that isn't lowercase letters, digits and single hyphens falls back to the file name.
    slug: z.preprocess((v) => (typeof v === "string" && SLUG.test(v.trim()) ? v.trim() : null), z.string().nullable()),
    // Earlier addresses (/city/old-slug/), each sent to the current one with a permanent redirect. The editor
    // adds them when the address changes; the redirects are written by astro.config.mjs.
    formerUrls: z.preprocess((v) => (Array.isArray(v) ? v.filter((u) => typeof u === "string" && SHOP_PATH.test(u)) : []), z.array(z.string())),
    // The address at the last save, kept by the editor so it knows when the address changes.
    livePath: opt(z.string()),
    // File name of a city guide, e.g. "paris". Shops whose city is missing or hidden are left out.
    city: z.string(),
    neighbourhood: z.string(),
    category: z.string(),
    categories: z.array(z.string()).default([]),
    price: z.coerce.number().int().min(1).max(4),
    address: z.string(),
    lat: z.coerce.number(),
    lng: z.coerce.number(),
    timezone: z.string(),
    hours: z.object({ mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day }),
    // Tick when the opening hours couldn't be confirmed. Also assumed when every day is empty.
    hoursUnknown: z.boolean().default(false),
    // A short line under the hours table, e.g. "Open Thu–Sat only" or "Expect a queue".
    hoursNote: opt(z.string()),
    // Holidays, summer breaks, renovations: see `closures` above. These win over public holidays.
    closures,
    // Brand stores (the brand's own shop) and department stores are marked and grouped apart.
    storeType: opt(z.enum(["independent", "brandStore", "department"])).transform((v) => v ?? "independent"),
    lede: z.string(),
    // A few plain sentences about the shop, shown under the lede on the shop page.
    description: opt(z.string()),
    why: z.string(),
    lookFor: z.array(z.string()).default([]),
    features: z.array(z.string()).default([]),
    tip: opt(z.string()),
    // Only a real web address: anything else (javascript:, data:) is dropped rather than linked.
    website: z.preprocess((v) => (typeof v === "string" && /^https?:\/\//i.test(v.trim()) ? v.trim() : null), z.string().nullable()),
    instagram: opt(z.string()),
    // The shop's photos, in the order the shop page shows them. The first is the cover: the photo on
    // cards, lists, maps and the share image. Each comes from an Instagram post (its link, the account
    // and the day it was posted, shown on the photo), from another page (its link, the source and the
    // date) or carries a credit (older photos). Rows without a photo are skipped.
    photos: z.preprocess(photoList, z.array(z.object({
      image: z.string(),
      post: z.preprocess(instagramPost, z.string().nullable()),
      username: z.preprocess((v) => (typeof v === "string" && /^@?[A-Za-z0-9._]{1,30}$/.test(v.trim()) ? v.trim().replace(/^@/, "") : null), z.string().nullable()),
      date: z.preprocess((v) => (typeof v === "string" && DATE.test(v.trim().slice(0, 10)) ? v.trim().slice(0, 10) : null), z.string().nullable()),
      credit: opt(z.string()),
      // A photo from anywhere else: the page it came from and whose it is ("Papier Peint", "papier-peint.example").
      link: z.preprocess(webLink, z.string().nullable()),
      source: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : null), z.string().nullable()),
      // A video post: the photo is its cover picture, and the shop page adds a play button that opens the post.
      video: z.preprocess((v) => v === true, z.boolean()),
    }))),
    order: z.coerce.number().default(999),
    lastVerified: opt(z.string()),
    placeholderHue: z.coerce.number().default(30),
  }),
});

const guides = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/guides" }),
  schema: z.object({
    name: z.string(),
    published: z.boolean().default(true),
    // List the city even when it has fewer addresses than the site's publishing threshold.
    forcePublish: z.boolean().default(false),
    country: z.string(),
    timezone: z.string(),
    order: z.coerce.number().default(999),
    updated: z.string(),
    desk: opt(z.string()),
    intro: z.string(),
    // One line for guide cards and search results; the intro is used when it is empty.
    short: opt(z.string()),
    cover: opt(z.string()),
    coverCredit: opt(z.string()),
    neighbourhoods: z.array(z.object({ name: z.string(), line: z.string() })).default([]),
    day: opt(z.object({
      note: z.string().default(""),
      stops: z.array(z.object({ time: z.string(), shop: opt(z.string()), title: opt(z.string()), text: z.string() })).default([]),
    })),
    bringHome: z.array(z.object({ item: z.string(), shop: z.string(), photo: opt(z.string()), photoCredit: opt(z.string()) })).default([]),
    // Closures for every shop in the city (a local festival, a city-wide strike day). A shop's own closures win.
    closures,
    // Lines that replace the country's shopping practicalities (Site settings) for this city; empty keeps them.
    practical: z.preprocess((v) => (v && typeof v === "object" ? v : {}), z.object({
      taxFree: opt(z.string()), sundays: opt(z.string()), sales: opt(z.string()), paying: opt(z.string()),
    })),
    afterHours: z.string(),
    tip: z.string(),
  }),
});

const edits = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/edits" }),
  schema: z.object({
    published: z.boolean().default(true),
    kicker: z.string(),
    title: z.string(),
    dek: z.string(),
    order: z.coerce.number().default(999),
    cover: opt(z.string()),
    coverCredit: opt(z.string()),
    intro: opt(z.string()),
    items: z.array(z.object({ shop: z.string(), note: z.string().default("") })),
    outro: opt(z.string()),
  }),
});

export const collections = { shops, guides, edits };

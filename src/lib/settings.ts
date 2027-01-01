// Loads the editable site settings (the JSON files in src/data, edited in the browser editor)
// and fills in safe defaults, so an empty or missing field never breaks a page.
import { z } from "astro/zod";
import siteRaw from "../data/site.json";
import homeRaw from "../data/home.json";
import aboutRaw from "../data/about.json";
import labelsRaw from "../data/labels.json";
import taxonomyRaw from "../data/taxonomy.json";
import choiceRaw from "../data/editors-choice.json";
import formsRaw from "../data/forms.json";
import practicalRaw from "../data/practical.json";
import icons from "../data/icons.json";

const s = (d = "") => z.preprocess((v) => (v == null ? d : v), z.string());
const n = (d: number) => z.preprocess((v) => (v == null || v === "" ? d : v), z.coerce.number());
const b = (d: boolean) => z.preprocess((v) => (v == null ? d : v), z.boolean());
// Menu and footer links come from the editor: only addresses on this site, https, mail and phone links
// are kept, so a "javascript:" or "data:" address can never end up in a link.
const safeUrl = (u: string, fallback = "/") => (/^(\/(?!\/)|#|https?:\/\/|mailto:|tel:)/i.test(u.trim()) ? u.trim() : fallback);
const link = z.object({ label: s(), url: z.preprocess((v) => (v == null ? "/" : safeUrl(String(v))), z.string()) });

const Site = z.object({
  name: s("City guide"),
  url: s("https://example.com"),
  // Shown on the privacy and terms pages. Empty: those pages leave the address out.
  contact: s(),
  // Cloudflare Turnstile's site key for the forms. Public by design; the secret key lives in Cloudflare.
  turnstileSiteKey: s(),
  tagline: s(),
  showTagline: b(true),
  description: s(),
  // The author named in every page's <head> for link previews. Empty: the site name.
  author: s(),
  // Share image for pages without their own (Guides, Addresses, Saved…). Empty: a drawn card.
  shareImage: s(),
  // image: the logo for dark pages (white artwork). imageLight: for light pages; empty = the dark one, inverted.
  logo: z.object({ mode: z.enum(["text", "logo", "both"]).catch("text"), image: s(), imageLight: s(), height: n(36) }).catch({ mode: "text", image: "", imageLight: "", height: 36 }),
  favicon: s(),
  // Cities with fewer addresses than this stay off the lists and out of search engines until they grow.
  minAddressesToPublish: n(5),
  menu: z.array(link).catch([]),
  // Analytics only ever load after the visitor allows them (src/scripts/consent.ts).
  analytics: z.object({ provider: z.enum(["none", "ga4", "plausible", "cloudflare"]).catch("none"), id: s() }).catch({ provider: "none", id: "" }),
  footer: z.object({
    text: s(),
    columns: z.array(z.object({ title: s(), links: z.array(link).catch([]) })).catch([]),
  }).catch({ text: "", columns: [] }),
});

const Home = z.object({
  title: s(),
  description: s(),
  shareImage: s(),
  // Blocks are validated loosely here; each block component fills its own defaults.
  blocks: z.array(z.record(z.string(), z.any())).catch([]),
});

const About = z.object({
  title: s("About"),
  description: s(),
  shareImage: s(),
  blocks: z.array(z.record(z.string(), z.any())).catch([]),
  log: z.array(z.object({ date: s(), city: s(), text: s() })).catch([]),
});

const Taxonomy = z.object({
  categories: z.array(z.object({ key: s(), label: s() })).catch([]),
  features: z.array(z.object({ key: s(), name: s(), description: s(), icon: s("dot") })).catch([]),
});

// The editors' hand-picked addresses, in the order they should appear (Addresses page "Editors' order", shop lists).
const Choice = z.object({ addresses: z.array(z.string()).catch([]) });
export const CHOICE = Choice.parse(choiceRaw);

// Where each form goes is set in the editor and read by functions/api/form.js; the page only needs the texts.
const Form = (success: string) => z.object({ success: s(success) }).catch({ success });
const Forms = z.object({
  newsletter: Form("You're on the list."),
  suggest: Form("Thank you!"),
  desk: Form("Thank you. We'll be in touch."),
  bug: z.object({ success: s("Thanks, that's with us now."), title: s("Report a bug"), text: s(), button: s("Send report"), fileLabel: s("Screenshot or file (optional, up to 5 MB)") }).catch({ success: "Thanks, that's with us now.", title: "Report a bug", text: "", button: "Send report", fileLabel: "Screenshot or file (optional, up to 5 MB)" }),
});
export const FORMS = Forms.parse(formsRaw);

export const SITE = Site.parse(siteRaw);
export const HOME = Home.parse(homeRaw);
export const ABOUT = About.parse(aboutRaw);
const TAXONOMY = Taxonomy.parse(taxonomyRaw);

// Shopping practicalities per country (tax-free, Sundays, sales, paying), shown on every city page in
// that country. A city guide can replace any of them with its own line.
const PracticalText = { taxFree: s(), sundays: s(), sales: s(), paying: s() };
const Practical = z.object({
  intro: s(),
  checked: s(),
  // noTaxFree: the country has no tax-free shopping for visitors, so the general note is left out.
  countries: z.array(z.object({ country: s(), noTaxFree: b(false), ...PracticalText })).catch([]),
});
export const PRACTICAL = Practical.parse(practicalRaw);
export type PracticalKey = keyof typeof PracticalText;
export const PRACTICAL_KEYS = Object.keys(PracticalText) as PracticalKey[];
export const practicalFor = (country: string, own?: Partial<Record<PracticalKey, string | null>> | null) => {
  const base = PRACTICAL.countries.find((c) => c.country.toLowerCase() === country.trim().toLowerCase());
  return { ...Object.fromEntries(PRACTICAL_KEYS.map((k) => [k, (own?.[k] || base?.[k] || "").trim()])) as Record<PracticalKey, string>, noTaxFree: !!base?.noTaxFree };
};

// Page labels: whatever is missing falls back to the defaults below.
const LABEL_DEFAULTS = {
  guides: { title: "Guides", intro: "" },
  guide: { neighbourhoods: "Neighbourhoods", neighbourhoodsText: "", day: "A day in", dayText: "", bringHome: "Bring home", bringHomeText: "", practical: "Practical", practicalText: "Shopping in {city}: what to know before you get to the till.", taxFree: "Tax-free shopping", sundays: "Sundays and opening", sales: "Sales", paying: "Paying", beforeYouGo: "Before you go", afterHours: "After hours", moreGuides: "More guides", noDesk: "", saveAll: "Save all", viewList: "View as a list" },
  shop: { why: "Why it's here", lookFor: "Look out for", goodToKnow: "Good to know", visit: "Visit", fromGuide: "From the {city} guide", readGuide: "Read the guide", hours: "Opening hours", where: "Where", details: "Details", alsoIn: "Also in {city}", branches: "More from {brand}", showMore: "Show more", showAll: "Show all", goBack: "Go back", goTop: "Go to top" },
  brandStore: { eyebrow: "Brand store", title: "The brand's own shop", short: "Run by the brand itself, usually one of several.", why: "We include a brand store when the shop is worth a visit in its own right: the space, the full range, or the way it is presented, not only the product.", link: "See all brand stores" },
  department: { name: "Department store", desc: "Many brands under one roof" },
  articles: { title: "Articles", intro: "" },
  addresses: { title: "Addresses", intro: "", empty: "Nothing matches all of these." },
  saved: { title: "Saved", intro: "", empty: "Nothing saved yet.", emptyButton: "Browse the guides" },
  thanks: { title: "Thank you", text: "", button: "Back to the guide" },
  notFound: { title: "Page not found", text: "" },
};
type Labels = typeof LABEL_DEFAULTS;
const raw = labelsRaw as Record<string, Record<string, string>>;
export const LABELS = Object.fromEntries(
  Object.entries(LABEL_DEFAULTS).map(([k, def]) => [k, { ...def, ...Object.fromEntries(Object.entries(raw[k] ?? {}).filter(([, v]) => v != null && v !== "")) }]),
) as Labels;

// "{city}" style placeholders in labels
export const fill = (text: string, vars: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

export const CATEGORIES: Record<string, string> = Object.fromEntries(TAXONOMY.categories.filter((c) => c.key).map((c) => [c.key, c.label || c.key]));
export const FEATURES: Record<string, { name: string; desc: string; icon: string }> = Object.fromEntries(
  TAXONOMY.features.filter((f) => f.key).map((f) => [f.key, { name: f.name || f.key, desc: f.description, icon: (icons as Record<string, string>)[f.icon] ?? (icons as Record<string, string>).dot }]),
);
export const categoryLabel = (k: string) => CATEGORIES[k] ?? k.charAt(0).toUpperCase() + k.slice(1);

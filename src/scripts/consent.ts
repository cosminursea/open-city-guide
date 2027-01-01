/* Cookie and storage consent. Loaded on every page (see CookieConsent.astro).

   Rules this follows:
   - Analytics are the only optional category, and nothing loads until it is allowed.
   - "optin" visitors (the default, and any unknown country) must say yes. "optout" visitors are
     told and can say no. A Global Privacy Control signal always counts as no.
   - Reject is as easy as Accept, there is no cookie wall, and the choice can be changed from the
     footer at any time. The choice is remembered for 12 months, or until the wording changes.
   - Only the choice itself is stored (in this browser, not sent anywhere). */

type Mode = "optin" | "optout";
type Saved = { v: number; analytics: boolean; mode: Mode; at: number };

const KEY = "guide-consent";
const VERSION = 1; // raise when the categories or their wording change, to ask everyone again
const MAX_AGE = 365 * 864e5;

const cfg = JSON.parse(document.getElementById("guide-consent-config")?.textContent || "{}") as { provider?: string; id?: string };
const root = document.getElementById("guide-consent")!;
const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
const banner = $("[data-cc-banner]"), prefs = $<HTMLDialogElement>("[data-cc-prefs]"), toggle = $<HTMLInputElement>("[data-cc-analytics]");

const gpc = (navigator as any).globalPrivacyControl === true;
const read = (): Saved | null => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null") as Saved | null;
    return s && s.v === VERSION && Date.now() - s.at < MAX_AGE ? s : null;
  } catch { return null; }
};
const write = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };

let mode: Mode = "optin";
let lastFocus: HTMLElement | null = null;

/* ---------- Analytics: one place that switches the provider on or off ---------- */
let loaded = false;
const script = (src: string, attrs: Record<string, string> = {}) => {
  const el = document.createElement("script");
  el.async = true; el.src = src;
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  document.head.appendChild(el);
};

function setAnalytics(on: boolean) {
  const { provider, id } = cfg;
  if (provider === "ga4" && id) {
    const w = window as any;
    w.dataLayer = w.dataLayer || [];
    w.gtag = w.gtag || function () { w.dataLayer.push(arguments); };
    // Consent Mode v2: everything denied by default; ads are never granted (this site shows none).
    if (!loaded) w.gtag("consent", "default", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    w.gtag("consent", "update", { analytics_storage: on ? "granted" : "denied" });
    if (on && !loaded) { w.gtag("js", new Date()); w.gtag("config", id, { anonymize_ip: true, allow_google_signals: false }); script(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`); loaded = true; }
    if (!on && loaded) document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter((n) => n === "_ga" || n.startsWith("_ga_")).forEach((n) => { document.cookie = `${n}=; Max-Age=0; Path=/`; document.cookie = `${n}=; Max-Age=0; Path=/; Domain=${location.hostname.replace(/^www\./, ".")}`; });
  } else if (provider === "plausible" && id && on && !loaded) { script("https://plausible.io/js/script.js", { defer: "", "data-domain": id }); loaded = true; }
  else if (provider === "cloudflare" && id && on && !loaded) { script("https://static.cloudflareinsights.com/beacon.min.js", { "data-cf-beacon": JSON.stringify({ token: id }) }); loaded = true; }
  document.dispatchEvent(new CustomEvent("guide:consent", { detail: { analytics: on } }));
}

/* ---------- Banner and preferences ---------- */
const hideBanner = () => { banner.classList.remove("in"); setTimeout(() => { banner.hidden = true; }, 250); };

function decide(analytics: boolean) {
  write({ v: VERSION, analytics, mode, at: Date.now() });
  setAnalytics(analytics);
  if (prefs.open) prefs.close();
  hideBanner();
  // Hand focus back to where the visitor was, so keyboard users are not dropped at the top.
  lastFocus?.isConnected && lastFocus.focus(); lastFocus = null;
}

function openPrefs(from?: HTMLElement | null) {
  lastFocus = from ?? (document.activeElement as HTMLElement | null);
  toggle.checked = (read()?.analytics) ?? (mode === "optout" && !gpc);
  prefs.showModal();
}

function showBanner() {
  root.dataset.mode = mode;
  banner.hidden = false;
  requestAnimationFrame(() => banner.classList.add("in"));
}

root.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("[data-cc]");
  if (!t) return;
  const a = t.dataset.cc;
  if (a === "accept") decide(true);
  else if (a === "reject") decide(false);
  else if (a === "custom") openPrefs(t);
  else if (a === "save") decide(toggle.checked);
  else if (a === "close") prefs.close();
});
// Clicking the dimmed backdrop closes the dialog too.
prefs.addEventListener("click", (e) => { if (e.target === prefs) prefs.close(); });
prefs.addEventListener("close", () => { lastFocus?.isConnected && lastFocus.focus(); lastFocus = null; });
// "Cookie settings" links anywhere on the site.
document.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("[data-cookie-settings]");
  if (t) { e.preventDefault(); openPrefs(t); }
});

/* ---------- Start ---------- */
async function start() {
  const saved = read();
  if (saved) { mode = saved.mode; setAnalytics(saved.analytics && !gpc); return; }

  try {
    const r = await fetch("/api/region", { cache: "no-store", signal: AbortSignal.timeout(2000) });
    if (r.ok) mode = (await r.json()).mode === "optout" ? "optout" : "optin";
  } catch { /* unknown location: stay strict */ }

  if (mode === "optout") {
    // Notice-and-opt-out regions: analytics run unless the browser says Global Privacy Control.
    setAnalytics(!gpc);
    if (gpc) { write({ v: VERSION, analytics: false, mode, at: Date.now() }); return; }
  } else {
    setAnalytics(false);
  }
  showBanner();
}
start();

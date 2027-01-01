// Tells the cookie banner which consent model applies to this visitor, from the country
// Cloudflare sees. Nothing is stored or logged: the answer goes straight back to the page.
//
//   "optin"  : analytics stay off until the visitor says yes. This is the default, and the
//              answer whenever the country is unknown (GDPR / UK PECR / most of Africa, Asia, LatAm).
//   "optout" : visitors are told and can switch analytics off (US, Australia and similar regimes).
//              A Global Privacy Control signal from the browser is always treated as an opt-out.
//
// Countries are listed here as the exceptions to "optin". Add one only after checking its rules.

const OPT_OUT = new Set(["US", "CA", "AU", "NZ", "SG", "HK", "JP"]);
// Regions inside an opt-out country where the stricter rule applies (Quebec's Law 25).
const OPT_IN_REGIONS = new Set(["CA-QC"]);

export function onRequestGet({ request }) {
  const cf = request.cf ?? {};
  const country = cf.country ?? "";
  const region = country && cf.regionCode ? `${country}-${cf.regionCode}` : "";
  const mode = OPT_OUT.has(country) && !OPT_IN_REGIONS.has(region) ? "optout" : "optin";
  return new Response(JSON.stringify({ mode, country }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

import { routeForPrint } from "./saved-route";
import { esc, plural, savedIds } from "./dom";

// Saved page exports: a printable list (saved as PDF from the print dialog) and a KML file
// that Google My Maps imports, which then shows up in the Google Maps app under Saved.
type ShopX = { name: string; city: string; cat: string; hood: string; address: string; lat: number; lng: number; hours: string; web: string; url: string };
const { site, shops }: { site: string; shops: Record<string, ShopX> } = JSON.parse(document.getElementById("guide-export")!.textContent!);

// The saved list is read fresh on every export, so it is never stale.
// Saved shops in page order (guides first, then editors' order within each city), grouped by city.
const byCity = () => {
  const ids = new Set(savedIds()), groups = new Map<string, ShopX[]>();
  Object.entries(shops).forEach(([id, s]) => { if (ids.has(id)) groups.set(s.city, [...(groups.get(s.city) ?? []), s]); });
  return groups;
};

const today = () => new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/* ---------- PDF ---------- */
const bare = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
function buildPrintList() {
  // In the route view the PDF is the route: numbered stops in walking order for the chosen day.
  const r = routeForPrint();
  if (r) {
    document.getElementById("print-list")!.innerHTML = `
    <div class="pl-top"><span>${esc(site)}</span><span>${esc(today())}</span></div>
    <h1 class="pl-title">${esc(r.title)}</h1>
    <p class="pl-sub">${esc(r.sub)}</p>
    <section class="pl-city">` + r.stops.map((s) => `
      <div class="pl-stop">
        <span class="pl-n">${s.n}</span>
        <div>${s.leg ? `<div class="pl-leg">${esc(s.leg)}</div>` : ""}<div class="pl-name">${esc(s.name)}</div><div class="pl-mut">${esc(s.meta)}</div></div>
        <div>${esc(s.address)}${s.web ? `<br><a class="pl-mut" href="${esc(s.web)}">${esc(bare(s.web))}</a>` : ""}</div>
        <div class="pl-mut">${esc(s.hours)}</div>
      </div>`).join("") + `
    </section>
    ${r.off.length ? `<p class="pl-note">Not on this route: ${esc(r.off.join(", "))}.</p>` : ""}
    ${r.links.length ? `<p class="pl-links">${r.links.map((l) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`).join(" &nbsp; ")}</p>` : ""}`;
    return;
  }
  const groups = byCity();
  let n = 0; groups.forEach((l) => (n += l.length));
  document.getElementById("print-list")!.innerHTML = `
    <div class="pl-top"><span>${esc(site)}</span><span>${esc(today())}</span></div>
    <h1 class="pl-title">Saved</h1>
    <p class="pl-sub">${plural(n, "address", "addresses")} in ${plural(groups.size, "city", "cities")}.</p>` +
    [...groups].map(([city, list]) => `
    <section class="pl-city">
      <div class="pl-city-h"><h2>${esc(city)}</h2><span>${plural(list.length, "address", "addresses")}</span></div>` +
      list.map((s) => `
      <div class="pl-shop">
        <div><div class="pl-name">${esc(s.name)}</div><div class="pl-mut">${esc(s.cat)}, ${esc(s.hood)}</div></div>
        <div>${esc(s.address)}${s.web ? `<br><a class="pl-mut" href="${esc(s.web)}">${esc(bare(s.web))}</a>` : ""}</div>
        <div class="pl-mut">${s.hours.split(", ").map(esc).join("<br>")}</div>
      </div>`).join("") + `
    </section>`).join("");
}
// Keep the list current for Ctrl/Cmd+P as well as the button.
window.addEventListener("beforeprint", buildPrintList);
document.querySelector("[data-export-pdf]")?.addEventListener("click", () => { buildPrintList(); window.print(); });

/* ---------- Google Maps (KML for My Maps import) ---------- */
const FILE = "saved-places.kml";
function downloadKml() {
  const x = (t: string) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  const folders = [...byCity()].map(([city, list]) => `
    <Folder><name>${x(city)}</name>${list.map((s) => `
      <Placemark>
        <name>${x(s.name)}</name>
        <address>${x(s.address)}</address>
        <description><![CDATA[${s.cat}, ${s.hood}<br>${s.address}<br>${s.hours}${s.web ? `<br>${s.web}` : ""}<br>${s.url}]]></description>
        <Point><coordinates>${s.lng},${s.lat},0</coordinates></Point>
      </Placemark>`).join("")}
    </Folder>`).join("");
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(site)}: saved</name>${folders}
</Document></kml>`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([kml], { type: "application/vnd.google-earth.kml+xml" }));
  a.download = FILE;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
const mapsBtn = document.querySelector<HTMLButtonElement>("[data-export-maps]");
const help = document.getElementById("maps-help")!;
mapsBtn?.addEventListener("click", () => {
  downloadKml();
  help.hidden = false; mapsBtn.setAttribute("aria-expanded", "true");
});
document.querySelector("[data-export-maps-again]")?.addEventListener("click", downloadKml);

/* ---------- Only offer exports when something is saved ---------- */
const tools = document.querySelector<HTMLElement>("[data-saved-tools]")!;
const paint = () => tools.classList.toggle("is-hidden", savedIds().length === 0);
document.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("[data-save]")) setTimeout(paint); });
window.addEventListener("storage", paint);
window.addEventListener("pageshow", (e) => { if (e.persisted) paint(); });
paint();

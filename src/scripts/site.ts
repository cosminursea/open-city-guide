import { readHours, status, todayRange, localNow } from "./hours";
import { savedIds, SAVED_KEY } from "./dom";

/* ---------- Focus rings only for keyboard use (see global.css) ---------- */
// Rings show only after someone moves with Tab. Typing, clicking or tapping never brings them back.
const kbd = (on: boolean) => document.documentElement.toggleAttribute("data-kbd", on);
addEventListener("pointerdown", () => kbd(false), true);
addEventListener("keydown", (e) => { if (e.key === "Tab") kbd(true); }, true);

const data = readHours();

/* ---------- Live open/closed status ---------- */
// Shops with unknown hours never count as open, and "all" means every listed city.
const listed = new Set(data.listed ?? []);
const openCount = (key: string) => Object.values(data.shops)
  .filter((s) => s.h && (key === "all" ? listed.has(s.city) : s.city === key) && status(s).open).length;

// Lines that only make sense with a live value ("3 open now", "local time 14:05") are not in the
// page itself: they wait in a <template> and are put in place here, then filled in below.
function expandLive() {
  document.querySelectorAll<HTMLElement>("[data-live]").forEach((el) => {
    const t = el.querySelector<HTMLTemplateElement>(":scope > template");
    if (t) el.replaceChildren(t.content.cloneNode(true));
    el.hidden = false;
  });
}

function paintStatus() {
  expandLive();
  document.querySelectorAll<HTMLElement>("[data-open]").forEach((el) => {
    const s = data.shops[el.dataset.open!]; if (!s) return;
    const st = status(s), range = todayRange(s), mode = el.dataset.mode;
    el.textContent = st.unknown ? (mode === "text" ? st.text : mode === "hours" ? "hours not confirmed" : mode === "today" ? "Hours not confirmed" : st.short)
      : mode === "text" ? st.text
      : mode === "today" ? (range ? `Today ${range}` : "Closed today")
      : mode === "hours" ? (range ? `today ${range}` : "closed today")
      : st.short;
  });
  document.querySelectorAll<HTMLElement>("[data-dot]").forEach((el) => {
    const s = data.shops[el.dataset.dot!]; if (!s) return;
    const st = status(s);
    el.classList.toggle("open", st.open); el.classList.toggle("unknown", st.unknown);
  });
  // Cards and rows: the cover photo goes black and white while the shop is closed (colour on hover).
  // Shops with unconfirmed hours are never greyed out.
  document.querySelectorAll<HTMLElement>("[data-shop-photo]").forEach((el) => {
    const s = data.shops[el.dataset.shopPhoto!]; if (!s) return;
    const st = status(s);
    el.classList.toggle("is-closed", !st.open && !st.unknown);
  });
  document.querySelectorAll<HTMLElement>("[data-open-count]").forEach((el) => { el.textContent = String(openCount(el.dataset.openCount!)); });
  // Home page: the build-time line ("358 addresses in 30 cities") becomes the live open-now count.
  document.querySelectorAll<HTMLElement>("[data-live-open]").forEach((el) => {
    el.textContent = `${openCount("all")} of ${el.dataset.total} ${el.dataset.text}`;
  });
  document.querySelectorAll<HTMLElement>("[data-local-time]").forEach((el) => { el.textContent = localNow(el.dataset.localTime!).time; });
  document.querySelectorAll<HTMLTableElement>("table[data-hours-tz]").forEach((t) => {
    const day = localNow(t.dataset.hoursTz!).day;
    t.querySelectorAll<HTMLTableRowElement>("tr[data-day]").forEach((tr) => {
      const on = Number(tr.dataset.day) === day;
      tr.classList.toggle("today", on);
      const lab = tr.querySelector("[data-today-label]"); if (lab) lab.textContent = on ? " (today)" : "";
    });
  });
}

/* ---------- Saved list (kept in this browser only) ---------- */
let saved = new Set(savedIds());
const persist = () => { try { localStorage.setItem(SAVED_KEY, JSON.stringify([...saved])); } catch {} };

function paintSaved() {
  document.querySelectorAll<HTMLButtonElement>("[data-save]").forEach((b) => {
    const on = saved.has(b.dataset.save!);
    b.classList.toggle("saved", on);
    // The name says what the button shows and what pressing it does, so it needs no pressed state as well.
    b.dataset.name ??= (b.getAttribute("aria-label") ?? "").replace(/^Save /, "");
    b.setAttribute("aria-label", on ? `Saved, remove ${b.dataset.name}` : `Save ${b.dataset.name}`);
    b.querySelector("path")?.setAttribute("fill", on ? "currentColor" : "none");
    const lab = b.querySelector("span"); if (lab) lab.textContent = on ? "Saved" : "Save";
  });
  document.querySelectorAll<HTMLElement>("[data-saved-count]").forEach((el) => { el.textContent = saved.size ? ` (${saved.size})` : ""; });
  document.querySelectorAll<HTMLButtonElement>("[data-save-many]").forEach((b) => {
    const all = b.dataset.saveMany!.split(",").every((s) => saved.has(s));
    b.textContent = all ? "All saved" : b.dataset.label || "Save all";
  });
  // Saved page
  const list = document.querySelector<HTMLElement>("[data-saved-list]");
  if (list) {
    list.querySelectorAll<HTMLElement>("[data-saved-card]").forEach((c) => c.classList.toggle("is-hidden", !saved.has(c.dataset.savedCard!)));
    list.querySelectorAll<HTMLElement>("[data-saved-group]").forEach((g) => g.classList.toggle("is-hidden", !g.querySelector("[data-saved-card]:not(.is-hidden)")));
    document.querySelector("[data-saved-empty]")?.classList.toggle("is-hidden", saved.size > 0);
    const c = document.querySelector("[data-saved-total]"); if (c) c.textContent = `${saved.size} ${saved.size === 1 ? "address" : "addresses"}`;
  }
}
document.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("[data-save],[data-save-many]"); if (!t) return;
  e.preventDefault();
  if (t.dataset.save) { const s = t.dataset.save; saved.has(s) ? saved.delete(s) : saved.add(s); }
  else { const list = t.dataset.saveMany!.split(","), all = list.every((s) => saved.has(s)); list.forEach((s) => (all ? saved.delete(s) : saved.add(s))); }
  persist(); paintSaved();
});
// A page opened before a new version went live asks for script files that are gone once it's replaced
// (the maps load theirs as they scroll into view), so the map never appears. Reload once to get the
// new version; the session note stops a page that keeps failing from reloading over and over.
window.addEventListener("vite:preloadError", (e) => {
  try { if (sessionStorage.getItem("guide-reloaded") === location.pathname) return; sessionStorage.setItem("guide-reloaded", location.pathname); } catch { return; }
  e.preventDefault(); location.reload();
});
window.addEventListener("storage", (e) => { if (e.key === SAVED_KEY) { saved = new Set(savedIds()); paintSaved(); } });
// Going back restores a page from memory as it was left (Safari especially), so pick up shops saved since.
window.addEventListener("pageshow", (e) => { if (e.persisted) { saved = new Set(savedIds()); paintSaved(); } });

/* ---------- Guide page: section tabs follow the scroll ---------- */
// The pill of the section being read is filled. A tap fills it straight away and holds it while the page
// scrolls there; after that, the section whose top has passed the line under the bar wins.
const tabs = [...document.querySelectorAll<HTMLButtonElement>("[data-goto]")];
const tabBar = document.querySelector<HTMLElement>(".tabs");
if (tabs.length && tabBar) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const secs = tabs.map((b) => document.getElementById(b.dataset.goto!)).filter((x): x is HTMLElement => !!x);
  const strip = tabBar.querySelector<HTMLElement>(".wrap");
  let current = "", hold = 0, holdTimer = 0, raf = 0;
  const setTab = (id: string) => {
    if (id === current) return;
    current = id;
    tabs.forEach((b) => b.dataset.goto === id ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current"));
    // Keep the filled pill in view inside the strip on narrow screens.
    const on = tabs.find((b) => b.dataset.goto === id);
    if (on && strip && strip.scrollWidth > strip.clientWidth) {
      const left = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
      strip.scrollTo({ left, behavior: reduce ? "auto" : "smooth" });
    }
  };
  const spy = () => {
    raf = 0;
    if (hold) return;
    const line = tabBar.getBoundingClientRect().bottom + 24;
    let id = secs[0]?.id ?? "";
    for (const s of secs) if (s.getBoundingClientRect().top <= line) id = s.id;
    // At the very bottom the last section may never reach the line: it is the one on screen.
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      const last = secs[secs.length - 1];
      if (last && last.getBoundingClientRect().top < window.innerHeight) id = last.id;
    }
    setTab(id);
  };
  const release = () => { if (!hold) return; hold = 0; clearTimeout(holdTimer); spy(); };
  tabs.forEach((b) => b.addEventListener("click", () => {
    const target = document.getElementById(b.dataset.goto!); if (!target) return;
    setTab(target.id);
    hold = 1; clearTimeout(holdTimer); holdTimer = window.setTimeout(release, 1200);
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  }));
  window.addEventListener("scroll", () => { if (hold) { clearTimeout(holdTimer); holdTimer = window.setTimeout(release, 150); } if (!raf) raf = requestAnimationFrame(spy); }, { passive: true });
  window.addEventListener("resize", () => { if (!raf) raf = requestAnimationFrame(spy); });
  // A wheel or touch from the reader ends the hold at once.
  ["wheel", "touchstart"].forEach((t) => window.addEventListener(t, release, { passive: true }));
  spy();
}

document.addEventListener("guide:repaint", () => { paintStatus(); paintSaved(); });
paintStatus(); paintSaved();
setInterval(paintStatus, 60_000);

document.dispatchEvent(new CustomEvent("guide:ready"));

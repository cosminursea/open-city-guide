// Shop page behaviour. Kept in its own file (not inline in the page) so the site's
// Content-Security-Policy can refuse every inline script.
import { readHours, upcoming, rangesText, dateText } from "./hours";
import { DAY_SHORT } from "../data/site";

/* Shop photos: two at a time on wider screens, one at a time on phones, scrolled sideways. When there is
   more than fits, there is one dot per screenful; the dots follow the scrolling and jump when tapped.
   They are redrawn when the screen changes between one and two photos at a time. */
(() => {
  const g = document.querySelector<HTMLElement>("[data-ig-track]"), w = document.querySelector<HTMLElement>("[data-gallery-dots]");
  if (!g || !w) return;
  const all = [...g.children] as HTMLElement[];
  const smooth = () => (matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth") as ScrollBehavior;
  const max = () => g.scrollWidth - g.clientWidth;
  // The photos shown (phones hide the placeholder that pads a single photo to a pair), and how many fit.
  const shown = () => all.filter((x) => x.offsetParent !== null);
  const step = () => { const s = shown(); return s.length > 1 ? s[1].offsetLeft - s[0].offsetLeft : g.clientWidth; };
  const perView = () => Math.max(1, Math.round((g.clientWidth + 1) / step()));
  let b: HTMLButtonElement[] = [], per = 0, count = 0;
  const draw = () => {
    const s = shown(), k = perView();
    if (k === per && s.length === count) return;
    per = k; count = s.length;
    const n = Math.ceil(s.length / k);
    w.replaceChildren(); b = [];
    w.hidden = n < 2;
    if (n < 2) return;
    for (let i = 0; i < n; i++) {
      const x = document.createElement("button"), from = i * k + 1, to = Math.min(s.length, from + k - 1);
      x.type = "button"; x.setAttribute("aria-label", from === to ? `Photo ${from} of ${s.length}` : `Photos ${from}–${to} of ${s.length}`);
      x.onclick = () => g.scrollTo({ left: Math.min(max(), s[i * k].offsetLeft - s[0].offsetLeft), behavior: smooth() });
      w.appendChild(x); b.push(x);
    }
  };
  const u = () => {
    if (!b.length) return;
    // At the far end the last dot is lit, even when an odd last photo shares the screen with the one before.
    let i = g.scrollLeft >= max() - 2 ? b.length - 1 : Math.round(g.scrollLeft / (per * step()));
    i = Math.max(0, Math.min(b.length - 1, i));
    b.forEach((x, j) => (j === i ? x.setAttribute("aria-current", "true") : x.removeAttribute("aria-current")));
  };
  draw(); u();
  g.addEventListener("scroll", u, { passive: true });
  addEventListener("resize", () => { draw(); u(); });
  if (all.length < 2) return;

  // A mouse can drag the photos too (touch and trackpads scroll them already). A drag never opens a link.
  let x0 = 0, left0 = 0, moved = false, down = false;
  g.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    down = true; moved = false; x0 = e.clientX; left0 = g.scrollLeft;
  });
  addEventListener("pointermove", (e) => {
    if (!down) return;
    const dx = e.clientX - x0;
    if (!moved && Math.abs(dx) < 6) return;
    if (!moved) { moved = true; g.style.scrollSnapType = "none"; g.style.cursor = "grabbing"; }
    e.preventDefault();
    g.scrollLeft = left0 - dx;
  });
  addEventListener("pointerup", () => {
    if (!down) return;
    down = false;
    if (!moved) return;
    const st = step(), to = Math.min(max(), Math.round(g.scrollLeft / st) * st);
    g.style.cursor = "";
    g.scrollTo({ left: to, behavior: smooth() });
    setTimeout(() => (g.style.scrollSnapType = ""), 400);
  });
  g.addEventListener("click", (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  g.addEventListener("dragstart", (e) => e.preventDefault());
})();

/* Desktop: the week's hours start open. */
(() => {
  const d = document.querySelector<HTMLDetailsElement>("[data-hours-acc]"), m = matchMedia("(min-width:1024px)");
  if (!d) return;
  const f = () => { if (m.matches) d.open = true; };
  f(); m.addEventListener("change", f);
})();

/* "Go back" returns to the page the visitor came from on this site; "Top" scrolls up. */
(() => {
  const b = document.querySelector("[data-go-back]"), t = document.querySelector("[data-go-top]");
  b?.addEventListener("click", (e) => {
    const r = document.referrer;
    if (history.length > 1 && r && new URL(r).origin === location.origin) { e.preventDefault(); history.back(); }
  });
  t?.addEventListener("click", () => scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }));
})();

/* Holidays, summer breaks and special hours in the next 60 days, under the opening hours. */
(() => {
  const el = document.querySelector<HTMLElement>("[data-closures]");
  const s = el && readHours().shops[el.dataset.closures!];
  if (!el || !s) return;
  const list = upcoming(s).slice(0, 5);
  if (!list.length) return;
  const wd = (d: string) => DAY_SHORT[(new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7];
  // "Thu 25 December", "24–26 December" or "28 July – 3 August"
  const when = (a: string, b: string) => a === b ? `${wd(a)} ${dateText(a)}`
    : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}–${dateText(b)}` : `${dateText(a)} – ${dateText(b)}`;
  const t = document.createElement("p"); t.className = "hours-exc-t"; t.textContent = "Coming up";
  const ul = document.createElement("ul");
  for (const x of list) {
    const li = document.createElement("li"), d = document.createElement("span"), w = document.createElement("span");
    d.className = "hours-exc-d"; d.textContent = when(x.from, x.to);
    w.textContent = x.maybe ? `${x.why}: public holiday, hours may differ` : `${x.h ? rangesText(x.h) : "Closed"}${x.why ? `, ${x.why}` : ""}`;
    li.append(d, w); ul.append(li);
  }
  el.replaceChildren(t, ul); el.hidden = false;
})();

// Practical cards on phones show three lines each; a card whose text runs longer opens on tap.
const cards = [...document.querySelectorAll<HTMLElement>(".pcard")];
const phone = matchMedia("(max-width:767px)");

function mark() {
  for (const c of cards) {
    const p = c.querySelector("p")!, open = c.classList.contains("is-open");
    const long = phone.matches && (open || p.scrollHeight > p.clientHeight + 1);
    c.classList.toggle("is-long", long);
    if (long) {
      c.setAttribute("role", "button");
      c.tabIndex = 0;
      c.setAttribute("aria-expanded", String(open));
      c.querySelector(".pcard-more")!.textContent = open ? "Less" : "More";
    } else {
      c.removeAttribute("role");
      c.removeAttribute("tabindex");
      c.removeAttribute("aria-expanded");
    }
  }
}

function toggle(c: HTMLElement) {
  if (!c.classList.contains("is-long")) return;
  c.classList.toggle("is-open");
  mark();
}

for (const c of cards) {
  c.addEventListener("click", () => toggle(c));
  c.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && c.classList.contains("is-long")) { e.preventDefault(); toggle(c); }
  });
}
phone.addEventListener("change", () => { cards.forEach((c) => c.classList.remove("is-open")); mark(); });
let t = 0;
addEventListener("resize", () => { clearTimeout(t); t = window.setTimeout(mark, 150); });
mark();

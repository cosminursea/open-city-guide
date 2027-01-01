// Sends the site's forms without leaving the page (they still work without JavaScript: the server
// answers a plain post with a redirect to /thanks/), and runs the "Report a bug" overlay.
// The status line sits inside the form, or right after it (the newsletter pill).
const noteOf = (f: HTMLFormElement) => f.querySelector<HTMLElement>(".form-note") ?? f.parentElement?.querySelector<HTMLElement>(":scope > .form-note") ?? null;
const dialog = document.getElementById("bug-dialog") as HTMLDialogElement | null;

// Cloudflare Turnstile ("are you human"), only when a site key was set at build. It loads the first time
// someone starts filling in a form, is invisible for most people, and only shows a box when Cloudflare
// isn't sure. Each answer works once, so the widget is reset after every send.
type Turnstile = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id: string) => void };
const siteKey = document.querySelector<HTMLMetaElement>('meta[name="turnstile-site-key"]')?.content || "";
let api: Promise<Turnstile> | null = null;
const widgets = new WeakMap<HTMLFormElement, { id: string; token: string; waiting: ((t: string) => void)[] }>();

function loadTurnstile() {
  return api ??= new Promise<Turnstile>((resolve, reject) => {
    (window as any).csTurnstileReady = () => resolve((window as any).turnstile);
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=csTurnstileReady";
    s.async = true;
    s.onerror = () => { api = null; reject(new Error("The spam check couldn't load. Please check your connection and try again.")); };
    document.head.append(s);
  });
}

async function widgetFor(f: HTMLFormElement) {
  let w = widgets.get(f);
  if (w || !siteKey) return w;
  w = { id: "", token: "", waiting: [] };
  widgets.set(f, w);
  const box = document.createElement("div");
  box.className = "guide-turnstile";
  // The one-line newsletter form has no room inside: the box goes just below it.
  const btn = f.querySelector("button[type=submit]");
  if (f.classList.contains("inline-form") || !btn) f.after(box); else btn.before(box);
  try {
    const t = await loadTurnstile();
    const entry = w;
    entry.id = t.render(box, {
      sitekey: siteKey,
      action: (f.querySelector<HTMLInputElement>("input[name=form]")?.value || "form"),
      appearance: "interaction-only",
      "response-field": false,
      callback: (token: string) => { entry.token = token; entry.waiting.splice(0).forEach((r) => r(token)); },
      "expired-callback": () => { entry.token = ""; },
      "error-callback": () => { entry.token = ""; },
    });
  } catch (err) { widgets.delete(f); box.remove(); throw err; }
  return w;
}

// The token for this form, waiting for Turnstile if it hasn't answered yet.
async function tokenFor(f: HTMLFormElement, note: HTMLElement | null) {
  const w = await widgetFor(f);
  if (!w) return "";
  if (w.token) return w.token;
  if (note) note.textContent = "Checking you're not a robot…";
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The spam check didn't finish. If a box appeared above, please complete it and send again.")), 60000);
    w.waiting.push((t) => { clearTimeout(timer); resolve(t); });
  });
}

function resetToken(f: HTMLFormElement) {
  const w = widgets.get(f); if (!w?.id) return;
  w.token = "";
  (window as any).turnstile?.reset(w.id);
}

if (siteKey) document.addEventListener("focusin", (e) => {
  const f = (e.target as HTMLElement).closest<HTMLFormElement>("form[data-guide-form]");
  if (f) widgetFor(f).catch(() => {});
});

function resetForm(f: HTMLFormElement) {
  f.classList.remove("is-sent");
  const note = noteOf(f); if (note) { note.textContent = ""; note.classList.remove("is-error"); }
}

document.addEventListener("submit", async (e) => {
  const f = (e.target as HTMLElement).closest<HTMLFormElement>("form[data-guide-form]"); if (!f) return;
  e.preventDefault();
  const note = noteOf(f), btn = f.querySelector<HTMLButtonElement>("button[type=submit]");
  // Where the visitor was, for bug reports.
  const page = f.querySelector<HTMLInputElement>("input[name=page]"), agent = f.querySelector<HTMLInputElement>("input[name=agent]");
  if (page) page.value = location.href;
  if (agent) agent.value = `${navigator.userAgent} (${innerWidth}×${innerHeight})`;
  const file = f.querySelector<HTMLInputElement>("input[type=file]"), max = Number(file?.dataset.maxMb || 5) * 1024 * 1024;
  if (file?.files?.[0] && file.files[0].size > max) { if (note) { note.textContent = `That file is too large. Please keep it under ${file.dataset.maxMb} MB.`; note.classList.add("is-error"); } return; }
  if (btn) btn.disabled = true;
  if (note) { note.textContent = "Sending…"; note.classList.remove("is-error"); }
  try {
    const body = new FormData(f);
    const token = await tokenFor(f, note);
    if (token) body.set("cf-turnstile-response", token);
    if (note) note.textContent = "Sending…";
    const r = await fetch(f.action, { method: "POST", body, headers: { Accept: "application/json" } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || "Something went wrong. Please try again.");
    f.reset(); f.classList.add("is-sent");
    if (note) note.textContent = f.dataset.success || "Thank you.";
  } catch (err) {
    if (note) { note.textContent = (err as Error).message; note.classList.add("is-error"); }
  } finally { if (btn) btn.disabled = false; resetToken(f); }
});

const open = () => { if (!dialog) return; const f = dialog.querySelector<HTMLFormElement>("form"); if (f) resetForm(f); dialog.showModal(); };
document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('a[href="#report-bug"]')) { e.preventDefault(); open(); }
  else if (t.closest("[data-bug-close]")) dialog?.close();
  else if (t === dialog) dialog.close();
});
if (location.hash === "#report-bug") open();

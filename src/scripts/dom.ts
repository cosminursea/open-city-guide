// Small helpers shared by the browser scripts. No side effects: importing this runs nothing.

// Text made safe to put inside HTML, attributes included.
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The saved list, kept in this browser only (written by site.ts).
export const SAVED_KEY = "guide-saved";
export const savedIds = (): string[] => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); } catch { return []; } };

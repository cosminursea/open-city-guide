// Markdown from the editor (free text blocks, Edits articles) to safe HTML. The text is written by
// editors, but it is cleaned anyway: only ordinary formatting survives, so nothing pasted into the
// editor, and nobody who got hold of an editor account, can put a script or a hostile link on the site.
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ["p", "br", "hr", "strong", "b", "em", "i", "u", "s", "del", "blockquote", "ul", "ol", "li", "h2", "h3", "h4", "a", "code", "pre", "img", "sup", "sub", "table", "thead", "tbody", "tr", "th", "td"],
  allowedAttributes: { a: ["href", "title", "rel", "target"], img: ["src", "alt", "title", "width", "height", "loading"], th: ["align"], td: ["align"] },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: { img: ["http", "https"] },
  allowProtocolRelative: false,
  transformTags: {
    a: (tag, attribs) => {
      const external = /^https?:/i.test(attribs.href ?? "");
      return { tagName: "a", attribs: { ...attribs, ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}) } };
    },
  },
};

export const md = (v: unknown): string => {
  const text = typeof v === "string" ? v.trim() : "";
  return text ? sanitizeHtml(marked.parse(text, { async: false }) as string, OPTIONS) : "";
};

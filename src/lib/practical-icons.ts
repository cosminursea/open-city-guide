// Line icons for the Practical cards on city guides, drawn on a 24×24 grid in the site's stroke style.
const S = 'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
export const PRACTICAL_ICONS = {
  // A receipt with a percent sign
  taxFree: `<path d="M4.5 3h15v18l-2.5-1.5-2.5 1.5-2.5-1.5-2.5 1.5-2.5-1.5-2.5 1.5z" ${S}/><path d="M9 15l6-6" ${S}/><circle cx="9.5" cy="9.5" r="1.2" ${S}/><circle cx="14.5" cy="14.5" r="1.2" ${S}/>`,
  // A calendar
  sundays: `<rect x="3.5" y="5" width="17" height="15.5" rx="2.5" ${S}/><path d="M3.5 10h17M8 3v4M16 3v4" ${S}/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" ${S} stroke-width="2"/>`,
  // A price tag
  sales: `<path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1a1 1 0 0 1 .7.3l7.4 7.4a1 1 0 0 1 0 1.4l-8.1 8.1a1 1 0 0 1-1.4 0l-7.4-7.4a1 1 0 0 1-.3-.7z" ${S}/><circle cx="8.5" cy="8.5" r="1.5" ${S}/>`,
  // A bank card
  paying: `<rect x="2.5" y="5" width="19" height="14" rx="2.5" ${S}/><path d="M2.5 9.5h19M6.5 15h4" ${S}/>`,
  // A compass
  beforeYouGo: `<circle cx="12" cy="12" r="9" ${S}/><path d="M15.5 8.5l-2 5-5 2 2-5z" ${S}/>`,
  // A crescent moon
  afterHours: `<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" ${S}/>`,
};

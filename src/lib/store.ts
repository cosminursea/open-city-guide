// Store types: most shops are independent; brand stores (the brand's own shop) and department
// stores get a badge and a filter on Addresses. Brand stores sit among the neighbourhoods like any shop.
import type { Shop } from "./content";
import { LABELS } from "./settings";

// Icons are 16×16 SVG paths, drawn like the ones in src/data/icons.json.
const SHOPFRONT = '<path d="M2.5 6.5V13.5h11V6.5M1.8 6.5 3 2.5h10l1.2 4z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M6.5 13.5v-4h3v4" fill="none" stroke="currentColor" stroke-width="1.4"/>';
const BUILDING = '<path d="M3 13.5V3.5h10v10M1.5 13.5h13M5.5 6h1.5M9 6h1.5M5.5 9h1.5M9 9h1.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>';
export const STORE_TYPES: Record<string, { name: string; desc: string; icon: string } | null> = {
  independent: null,
  brandStore: { name: LABELS.brandStore.eyebrow, desc: LABELS.brandStore.short, icon: SHOPFRONT },
  department: { name: LABELS.department.name, desc: LABELS.department.desc, icon: BUILDING },
};
export const TYPE_FILTER: [string, string][] = [["independent", "Independent"], ["brandStore", LABELS.brandStore.eyebrow], ["department", LABELS.department.name]];

// What a brand store is and why it is listed (edited under Page labels); shown in the card badge and on the shop page.
export const BRAND_STORE = { ...LABELS.brandStore, icon: SHOPFRONT };

// schema.org type from the main category.
const SCHEMA: Record<string, string> = { fashion: "ClothingStore", books: "BookStore", design: "HomeGoodsStore" };
export const schemaType = (s: Shop) => (s.data.storeType === "department" ? "DepartmentStore" : SCHEMA[s.data.category] ?? "Store");

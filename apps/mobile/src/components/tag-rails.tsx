// Home rows tagged by what the products are (TVs, fridges…), by brand and by price, so the home page is full even
// while few stores have products. Each row is its own search, so it works across every store's catalogue.
import { useMemo } from "react";
import { anyCategory, MARKET_DEPARTMENTS, type CatalogProduct, type ProductQuery } from "@sotechy/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/use-async";

export interface TagRow {
  key: string;
  title: string;
  subtitle: string;
  products: CatalogProduct[];
  /** Params for the Shop tab's "see all" */
  seeAll: Record<string, string>;
}

interface RowSpec {
  key: string;
  title: string;
  subtitle: string;
  query: ProductQuery;
  seeAll: Record<string, string>;
  /** Only names that really are this kind of product (a search for "tv" can match other words) */
  match?: RegExp;
}

/** Products in each row */
const ROW_SIZE = 10;
/** A row shows once it has at least this many */
const MIN_ROW = 3;
/** The most tagged rows on the home page */
const MAX_ROWS = 12;
/** A row from stores' own categories shows from this many */
const MIN_SECTION_ROW = 2;
/** Nicer names for some sections on Home */
const SECTION_TITLES: Record<string, string> = { Accessories: "Watches & accessories" };

/** Product types, in the order they show. Missing ones are skipped, so new kinds can be listed before anyone sells them. */
const TYPES: RowSpec[] = [
  { key: "tv", title: "Smart TVs", subtitle: "Big screens for every room", query: { q: "tv" }, seeAll: { q: "tv", label: "Smart TVs" }, match: /\b(tv|television|uled|qled|oled)\b/i },
  { key: "fridge", title: "Refrigerators", subtitle: "Side-by-side, cross door and more", query: { q: "refrigerator" }, seeAll: { q: "refrigerator", label: "Refrigerators" } },
  { key: "big-tv", title: "Big screens, 65\" and up", subtitle: "For the full cinema feel", query: { q: "tv" }, seeAll: { q: "tv", label: "Smart TVs" }, match: /\b(6[5-9]|[7-9]\d|1\d\d)\s*(inch|"|”)/i },
  { key: "washer", title: "Washing machines", subtitle: "Top load, front load and twin tub", query: { q: "washing" }, seeAll: { q: "washing", label: "Washing machines" } },
  { key: "sxs", title: "Side-by-side fridges", subtitle: "Room for the whole family", query: { q: "SxS" }, seeAll: { q: "SxS", label: "Side-by-side fridges" } },
  { key: "qled", title: "QLED TVs", subtitle: "Brighter colour, sharper picture", query: { q: "qled" }, seeAll: { q: "qled", label: "QLED TVs" } },
  { key: "single-door", title: "Compact fridges", subtitle: "Single door, for small spaces", query: { q: "single door" }, seeAll: { q: "single door", label: "Compact fridges" } },
  { key: "freezer", title: "Freezers", subtitle: "Chest and upright freezers", query: { q: "freezer" }, seeAll: { q: "freezer", label: "Freezers" }, match: /\bfreezer\b(?!.*refrigerator)/i },
  { key: "ac", title: "Air conditioners", subtitle: "Stay cool", query: { q: "air condition" }, seeAll: { q: "air condition", label: "Air conditioners" } },
  { key: "audio", title: "Sound & audio", subtitle: "Soundbars and speakers", query: { q: "sound" }, seeAll: { q: "sound", label: "Sound & audio" } },
  { key: "phones", title: "Phones", subtitle: "Smartphones and accessories", query: { q: "phone" }, seeAll: { q: "phone", label: "Phones" } },
  { key: "laptops", title: "Laptops", subtitle: "For work and school", query: { q: "laptop" }, seeAll: { q: "laptop", label: "Laptops" } },
  { key: "kitchen", title: "Kitchen", subtitle: "Microwaves, cookers and more", query: { q: "microwave" }, seeAll: { q: "microwave", label: "Kitchen" } },
];

/** Price rows, after the types and brands */
const PRICES: RowSpec[] = [
  { key: "budget", title: "Under ₦350,000", subtitle: "Great value picks", query: { maxPrice: 350_000, sort: "price_desc" }, seeAll: { sort: "price_asc", label: "Under ₦350,000" } },
  { key: "premium", title: "Premium picks", subtitle: "The top of the range", query: { minPrice: 1_000_000, sort: "price_desc" }, seeAll: { sort: "price_desc", label: "Premium picks" } },
];

/** A shuffled copy, so the same rows don't always open on the same products */
function shuffled<T>(list: T[]) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * One store at a time, newest first within each: Sotechy, Melan, Sotechy, Melan… so every store with products
 * is seen, however many products the biggest one has
 */
export function mixStores<T>(list: T[], storeOf: (item: T) => string | null | undefined): T[] {
  const groups = new Map<string, T[]>();
  for (const item of list) {
    const key = storeOf(item) ?? "sotechy";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  const queues = [...groups.values()];
  const out: T[] = [];
  for (let i = 0; out.length < list.length; i++) for (const q of queues) if (q[i]) out.push(q[i]);
  return out;
}

/** "Glasses and sunglasses" and "Glasses & sunglasses", "Men accessories" and "Men's accessories" are the same */
const norm = (c: string) => c.toLowerCase().replace(/&/g, "and").replace(/['’]s\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Which section of the market a store's category belongs to */
const SECTION_OF = new Map<string, { title: string; items: string[] }>();
for (const d of MARKET_DEPARTMENTS) for (const sec of d.sections) for (const item of sec.items) SECTION_OF.set(norm(item), { title: SECTION_TITLES[sec.name] ?? sec.name, items: sec.items });

export function useTagRows() {
  const { data } = useAsync(async () => {
    const facets = await api.productFacets().catch(() => null);
    // Brands with enough products for a row of their own, biggest first
    const brands: RowSpec[] = (facets?.brands ?? [])
      .filter((b) => b.count >= 4)
      .slice(0, 3)
      .map((b) => ({ key: `brand-${b.name}`, title: `${b.name} store`, subtitle: `Genuine ${b.name}, sold on Sotechy`, query: { brands: [b.name] }, seeAll: { q: b.name, label: b.name } }));
    const specs = [...TYPES, ...brands, ...PRICES];
    const [newest, ...lists] = await Promise.all([
      api.products({ sort: "newest" }).catch(() => [] as CatalogProduct[]),
      ...specs.map((s) => api.products({ sort: "newest", ...s.query }).catch(() => [] as CatalogProduct[])),
    ]);
    // Stores' own categories, grouped into the market's sections (Watches and Glasses → Watches & accessories)
    const bySection = new Map<string, { title: string; items: string[]; list: CatalogProduct[] }>();
    for (const p of newest) {
      const sec = p.storeCategory ? SECTION_OF.get(norm(p.storeCategory)) : undefined;
      if (!sec) continue;
      if (!bySection.has(sec.title)) bySection.set(sec.title, { ...sec, list: [] });
      bySection.get(sec.title)!.list.push(p);
    }
    const sections = [...bySection.values()]
      .filter((x) => x.list.length >= MIN_SECTION_ROW)
      .map((x) => {
        const stores = [...new Set(x.list.map((p) => p.storeName ?? "Sotechy"))];
        return { key: `section-${x.title}`, title: x.title, subtitle: `From ${stores.slice(0, 2).join(" and ")}${stores.length > 2 ? " and more" : ""}`, seeAll: { category: anyCategory(...x.items), label: x.title }, list: x.list };
      });
    return { sections, specs: specs.map((s, i) => ({ s, list: s.match ? lists[i].filter((p) => s.match!.test(p.name)) : lists[i] })) };
  });
  // Types first, then brands and prices woven between them
  return useMemo<TagRow[]>(() => {
    if (!data) return [];
    // Every row takes turns between stores, so each store's products are seen
    const pick = (list: CatalogProduct[]) => mixStores(shuffled(list), (p) => p.storeSlug).slice(0, ROW_SIZE);
    const rows = data.specs
      .filter(({ list }) => list.length >= MIN_ROW)
      .map(({ s, list }) => ({ key: s.key, title: s.title, subtitle: s.subtitle, seeAll: s.seeAll, products: pick(list) }));
    const sectionRows: TagRow[] = data.sections.map((x) => ({ key: x.key, title: x.title, subtitle: x.subtitle, seeAll: x.seeAll, products: pick(x.list) }));
    const typeRows = rows.filter((r) => TYPES.some((t) => t.key === r.key));
    // Rows from other stores' categories come early, right after the first type
    const types = [...typeRows.slice(0, 1), ...sectionRows, ...typeRows.slice(1)];
    const others = rows.filter((r) => !TYPES.some((t) => t.key === r.key));
    const woven: TagRow[] = [];
    for (let i = 0; i < Math.max(types.length, others.length); i++) {
      if (types[i]) woven.push(types[i]);
      if (others[i]) woven.push(others[i]);
    }
    return woven.slice(0, MAX_ROWS);
  }, [data]);
}

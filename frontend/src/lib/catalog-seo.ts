import type { Product } from "@/lib/types";

export type BrewGuide = {
  method?: string;
  ratio?: string;
  notes?: string;
};

export const PRODUCT_KIND_KEYS = [
  "supplement",
  "beverage",
  "herbal_tea",
  "tea",
  "other",
] as const;

export type ProductKindLabels = Record<string, string>;

const ENGLISH_KIND_LABELS: ProductKindLabels = {
  supplement: "Supplement / Formula",
  beverage: "Beverage",
  herbal_tea: "Herbal tea",
  tea: "Tea",
  other: "Other",
};

const GOOGLE_CATEGORY_SUPPLEMENT =
  "Health & Beauty > Health Care > Fitness & Nutrition > Vitamins & Supplements";
const GOOGLE_CATEGORY_BEVERAGE =
  "Food, Beverages & Tobacco > Beverages";

export function productKindLabel(
  kind?: string | null,
  labels: ProductKindLabels = ENGLISH_KIND_LABELS,
): string | null {
  if (!kind) return null;
  return labels[kind] || labels.other || ENGLISH_KIND_LABELS.other;
}

export function looksLikeHtml(value: string): boolean {
  return /<[a-z][\s\S]*>/i.test(value);
}

const GOOGLE_CATEGORY_PERSONAL_CARE = "Health & Beauty > Personal Care";
const GOOGLE_CATEGORY_SNACKS =
  "Food, Beverages & Tobacco > Food Items > Snack Foods";
const GOOGLE_CATEGORY_SPORTS_DRINK =
  "Food, Beverages & Tobacco > Beverages > Sports & Energy Drinks";

function normalizeForMatch(value?: string | null): string {
  return (value || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o");
}

/**
 * Google ürün kategorisi: önce sitedeki kategoriye (kişisel bakım, atıştırmalık,
 * içecek) bakar; böylece takviye olmayan ürünler "Vitamins & Supplements"
 * altında gönderilip Türkiye'deki takviye kısıtına takılmaz. Gerçek takviyeler
 * takviye kategorisinde kalır.
 */
export function googleProductCategoryFor(product: {
  kind?: string | null;
  slug?: string | null;
  category?: { slug?: string | null; name?: string | null } | null;
}): string {
  const cat = `${normalizeForMatch(product.category?.slug)} ${normalizeForMatch(product.category?.name)}`;
  const slug = normalizeForMatch(product.slug);
  if (/kisisel[- ]bakim|personal[- ]care/.test(cat)) return GOOGLE_CATEGORY_PERSONAL_CARE;
  if (/atistirmalik|snack/.test(cat)) return GOOGLE_CATEGORY_SNACKS;
  if (/spor-icecegi|sports-drink/.test(slug)) return GOOGLE_CATEGORY_SPORTS_DRINK;
  if (/icecek|beverage/.test(cat)) return GOOGLE_CATEGORY_BEVERAGE;
  return googleProductCategory(product.kind);
}

export function googleProductCategory(kind?: string | null): string {
  switch (kind) {
    case "herbal_tea":
    case "tea":
    case "beverage":
      return GOOGLE_CATEGORY_BEVERAGE;
    case "supplement":
    default:
      return GOOGLE_CATEGORY_SUPPLEMENT;
  }
}

export function merchantProductType(
  product: Product,
  labels?: { productsPrefix?: string; defaultType?: string; kinds?: ProductKindLabels },
): string {
  const productsPrefix = labels?.productsPrefix ?? "Products";
  const defaultType = labels?.defaultType ?? `${productsPrefix} > Supplements`;
  const kindLabels = labels?.kinds ?? ENGLISH_KIND_LABELS;
  const category = product.category?.name?.trim();
  const kind = productKindLabel(product.kind, kindLabels);
  if (category && kind && category !== kind) {
    return `${category} > ${kind}`;
  }
  if (category) return category;
  if (kind) return `${productsPrefix} > ${kind}`;
  return defaultType;
}

export function productGtin(product: Product): string | null {
  const own = product.barcode?.trim();
  if (own) return own;
  const fromVariant = (product.variants || [])
    .map((v) => v.barcode?.trim())
    .find(Boolean);
  return fromVariant || null;
}

/** Google Product snippet / Merchant: sku & g:id en fazla 50 karakter; boş dize yasak. */
export const PRODUCT_SKU_MAX_LEN = 50;

/**
 * İlk geçerli adayı döndürür (trim, 1–50 karakter).
 * Hepsi boşsa `undefined` — şemada alanı hiç yazma.
 */
export function sanitizeProductSku(
  ...candidates: Array<string | null | undefined>
): string | undefined {
  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    const s = raw.trim();
    if (!s) continue;
    return s.length > PRODUCT_SKU_MAX_LEN
      ? s.slice(0, PRODUCT_SKU_MAX_LEN)
      : s;
  }
  return undefined;
}

export function asBrewGuide(raw: unknown): BrewGuide | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as BrewGuide;
  const guide: BrewGuide = {
    method: row.method?.trim() || undefined,
    ratio: row.ratio?.trim() || undefined,
    notes: row.notes?.trim() || undefined,
  };
  if (!guide.method && !guide.ratio && !guide.notes) {
    return null;
  }
  return guide;
}

const API_URL = 'https://world.openfoodfacts.org/api/v3/product';
const USER_AGENT = 'HomeVault/1.0.0';
const REQUEST_TIMEOUT_MS = 10_000;
const CACHE_LIMIT = 100;
const FIELDS = [
  'product_name',
  'product_name_en',
  'generic_name',
  'generic_name_en',
  'categories',
  'categories_tags',
].join(',');

type ApiProduct = Record<string, unknown>;
type ApiResponse = { product?: ApiProduct };

export type CatalogLookupResult =
  | { kind: 'found'; name: string | null; categories: string[] }
  | { kind: 'notFound' }
  | { kind: 'unavailable' }
  | { kind: 'unsupported' };

const resultCache = new Map<string, CatalogLookupResult>();

const BARCODE_LENGTHS: Record<string, number> = {
  ean13: 13,
  ean8: 8,
  upc_a: 12,
  upc_e: 8,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readStrings(value: unknown): string[] {
  if (typeof value === 'string') return value.split(',').map((part) => part.trim()).filter(Boolean);
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry) => {
    if (typeof entry === 'string') return [entry.trim()].filter(Boolean);
    if (!isRecord(entry)) return [];
    const label = entry.lc_name ?? entry.name ?? entry.id;
    return typeof label === 'string' && label.trim() ? [label.trim()] : [];
  });
}

function readProductName(product: ApiProduct): string | null {
  for (const key of ['product_name_en', 'product_name', 'generic_name_en', 'generic_name']) {
    const value = product[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function cacheResult(barcode: string, result: CatalogLookupResult): CatalogLookupResult {
  if (result.kind === 'unavailable' || result.kind === 'unsupported') return result;
  if (resultCache.size >= CACHE_LIMIT) {
    const oldestKey = resultCache.keys().next().value;
    if (oldestKey) resultCache.delete(oldestKey);
  }
  resultCache.set(barcode, result);
  return result;
}

export async function lookupProductByBarcode(
  barcodeValue: string,
  barcodeFormat: string
): Promise<CatalogLookupResult> {
  const barcode = barcodeValue.trim();
  const format = barcodeFormat.toLowerCase();
  const expectedLength = BARCODE_LENGTHS[format];
  if (!expectedLength || barcode.length !== expectedLength || !/^\d+$/.test(barcode)) {
    return { kind: 'unsupported' };
  }

  const cached = resultCache.get(barcode);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const fields = encodeURIComponent(FIELDS);
  const url = `${API_URL}/${encodeURIComponent(barcode)}.json?product_type=all&fields=${fields}&tags_lc=en`;

  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        // Open Food Facts asks API clients to identify their app in User-Agent.
        'User-Agent': USER_AGENT,
      },
      signal: controller.signal,
    });

    if (response.status === 404) return cacheResult(barcode, { kind: 'notFound' });
    if (!response.ok) return { kind: 'unavailable' };

    const payload = (await response.json()) as ApiResponse;
    if (!isRecord(payload.product)) return cacheResult(barcode, { kind: 'notFound' });

    const product = payload.product;
    return cacheResult(barcode, {
      kind: 'found',
      name: readProductName(product),
      categories: [...readStrings(product.categories_tags), ...readStrings(product.categories)],
    });
  } catch {
    return { kind: 'unavailable' };
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeCategory(value: string): string {
  const untagged = value.includes(':') ? value.slice(value.lastIndexOf(':') + 1) : value;
  return untagged.replace(/[-_]+/g, ' ').trim().toLowerCase();
}

export function findMatchingHouseholdCategory<T extends { id: string; name: string }>(
  productCategories: string[],
  householdCategories: T[]
): T | null {
  const catalogNames = new Set(productCategories.map(normalizeCategory).filter(Boolean));
  return householdCategories.find((category) => catalogNames.has(normalizeCategory(category.name))) ?? null;
}

/** The cart also reads inventory, without pulling in the product page DOM renderer. */
import type { Product } from './resources/products.ts';

/**
 * A product as a site sees it: active products only, with `image` (its address) and no stock count
 * (only whether it's `available`).
 */
export type SiteProduct = Pick<
  Product,
  | 'id'
  | 'sku'
  | 'name'
  | 'description'
  | 'price'
  | 'currency'
  | 'priceText'
  | 'category'
  | 'tags'
  | 'url'
  | 'available'
  | 'attributes'
> & {
  image: string | null;
  /** Sizes, colours… (absent: none): each has its own price and availability. */
  variants?: SiteProductVariant[];
};

/** A product's variant on a site: ordered on its own (the cart module adds it by id). */
export interface SiteProductVariant {
  id: string;
  name: string;
  sku: string | null;
  options: Record<string, string>;
  price: number | null;
  priceText: string;
  available: boolean;
}

export interface SiteProductsParams {
  category?: string;
  /** Only products in stock. */
  available?: boolean;
  /** Any of these tags. */
  tags?: string[];
  /** Matches name, SKU and description. */
  q?: string;
  /** The site's origin; default the page's own. */
  origin?: string;
  fetch?: typeof fetch;
}

/** The path every Zixip-hosted site serves its workspace's products at. */
export const SITE_PRODUCTS_PATH = '/_zixip/products';

/** Shared by the cart and product views. Only product views need the search and category filters. */
export async function readProductFeed(
  params: Pick<SiteProductsParams, 'origin' | 'fetch'>,
): Promise<SiteProduct[]> {
  const origin = params.origin ?? (globalThis as { location?: Location }).location?.origin;
  if (!origin) throw new Error('siteProducts: no origin (pass `origin` outside a browser)');
  const doFetch = params.fetch ?? fetch;
  const res = await doFetch(`${origin}${SITE_PRODUCTS_PATH}`, {
    headers: { accept: 'application/json' },
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(`siteProducts: ${res.status}`);
  const body: unknown = await res.json();
  const products: SiteProduct[] = [];
  if (typeof body === 'object' && body !== null && 'products' in body) {
    const list: unknown = body.products;
    if (Array.isArray(list)) for (const item of list) if (isSiteProduct(item)) products.push(item);
  }
  return products;
}

/** What the feed sends, checked for the fields this module reads. */
function isSiteProduct(item: unknown): item is SiteProduct {
  if (typeof item !== 'object' || item === null) return false;
  return (
    'id' in item &&
    typeof item.id === 'string' &&
    'name' in item &&
    typeof item.name === 'string' &&
    'available' in item &&
    typeof item.available === 'boolean' &&
    'tags' in item &&
    Array.isArray(item.tags) &&
    'attributes' in item &&
    typeof item.attributes === 'object'
  );
}

/**
 * Inventory on a Zixip-hosted site, live: prices, descriptions and stock come from the workspace's
 * products as they are now, with no key and no redeploy (a change shows within about a minute).
 * The site's own origin serves them at `/_zixip/products`, behind the same gate as the site (a
 * private site's products are for its members too).
 *
 * Read them in code:
 *
 *   const coffee = await Zixip.products({ category: 'Coffee', available: true });
 *
 * Or let plain HTML fill itself in (what an agent should write):
 *
 *   <article data-zixip-product="CB-1L">                    <!-- a SKU or a product id -->
 *     <h3 data-zixip-field="name">Cold brew</h3>
 *     <p data-zixip-field="priceText">$12.50</p>
 *     <p data-zixip-field="description"></p>
 *     <img data-zixip-field="image" alt="">
 *     <a data-zixip-field="url" data-zixip-buy>Buy</a>      <!-- hidden when sold out -->
 *     <span data-zixip-sold-out hidden>Sold out</span>       <!-- shown when sold out -->
 *   </article>
 *
 *   <div data-zixip-products data-category="Coffee" data-available="true">
 *     <template> …the same markup, without data-zixip-product… </template>
 *   </div>
 *
 *   <script src="/_zixip/sdk.js"></script>   (a Zixip-hosted site; elsewhere https://app.zixip.com/api/sdk.js)
 *   <script>Zixip.attachProducts()</script>
 *
 * Every filled element gets `data-zixip-available="true|false"` for CSS. Text written in the HTML
 * stays until the products arrive (and if they can't be read), so the page never shows empty.
 * Only browser APIs; does nothing outside a browser.
 */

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

/**
 * The workspace's active products, filtered here (the list is small: one request per page load,
 * cached by the browser briefly).
 * @example const items = await Zixip.products({ category: 'Coffee' });
 */
export async function siteProducts(params: SiteProductsParams = {}): Promise<SiteProduct[]> {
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
  const q = params.q?.trim().toLowerCase();
  return products.filter(
    (p) =>
      (params.category === undefined || p.category === params.category) &&
      (params.available !== true || p.available) &&
      (!params.tags?.length || params.tags.some((t) => p.tags.includes(t))) &&
      (!q || `${p.name} ${p.sku ?? ''} ${p.description}`.toLowerCase().includes(q)),
  );
}

const TEXT_FIELDS = [
  'name',
  'description',
  'priceText',
  'category',
  'sku',
  'currency',
  'price',
] as const;
type TextField = (typeof TEXT_FIELDS)[number];
const isTextField = (field: string): field is TextField =>
  (TEXT_FIELDS as readonly string[]).includes(field);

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

/** Puts one product into an element's `data-zixip-field` children (and the element itself). */
export function fillProduct(root: Element, product: SiteProduct): void {
  const targets = [root, ...root.querySelectorAll('[data-zixip-field]')];
  for (const el of targets) {
    const field = el.getAttribute('data-zixip-field');
    if (!field) continue;
    const value = field.startsWith('attributes.')
      ? (product.attributes[field.slice(11)] ?? '')
      : isTextField(field)
        ? product[field]
        : undefined;
    if (field === 'image' && el instanceof HTMLImageElement) {
      if (product.image) el.src = product.image;
      else el.hidden = true;
      if (!el.alt) el.alt = product.name;
    } else if (field === 'url' && el instanceof HTMLAnchorElement) {
      if (product.url) el.href = product.url;
      else el.hidden = true;
    } else if (typeof value === 'string' || typeof value === 'number') {
      el.textContent = String(value);
    }
  }
  const available = String(product.available);
  root.setAttribute('data-zixip-available', available);
  for (const buy of root.querySelectorAll<HTMLElement>('[data-zixip-buy]')) {
    buy.hidden = !product.available;
  }
  for (const out of root.querySelectorAll<HTMLElement>('[data-zixip-sold-out]')) {
    out.hidden = product.available;
  }
}

export interface AttachProductsOptions {
  /** Where to look. Default `document`. */
  root?: ParentNode;
  origin?: string;
  fetch?: typeof fetch;
}

/**
 * Fills every `[data-zixip-product]` (by SKU or id) and every `[data-zixip-products]` list (from
 * its `<template>`, filtered by `data-category`, `data-tags` (comma separated),
 * `data-available="true"` and `data-limit`). Fires `zixip:products` on the document with the
 * products when done. Returns the products, or [] when they can't be read.
 */
export async function attachProducts(options: AttachProductsOptions = {}): Promise<SiteProduct[]> {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc) return [];
  const root = options.root ?? doc;
  let products: SiteProduct[];
  try {
    products = await siteProducts({
      ...(options.origin ? { origin: options.origin } : {}),
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  } catch {
    return [];
  }
  const byKey = new Map<string, SiteProduct>();
  for (const p of products) {
    byKey.set(p.id, p);
    if (p.sku) byKey.set(p.sku.toLowerCase(), p);
  }
  for (const el of root.querySelectorAll('[data-zixip-product]')) {
    const key = el.getAttribute('data-zixip-product')?.trim().toLowerCase() ?? '';
    const product = byKey.get(key);
    if (product) fillProduct(el, product);
    else el.setAttribute('data-zixip-available', 'false');
  }
  for (const list of root.querySelectorAll('[data-zixip-products]')) {
    const template = list.querySelector('template');
    if (!template) continue;
    const tags = list
      .getAttribute('data-tags')
      ?.split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const limit = Number(list.getAttribute('data-limit') ?? '') || Infinity;
    const category = list.getAttribute('data-category');
    const items = products
      .filter(
        (p) =>
          (category === null || p.category === category) &&
          (list.getAttribute('data-available') !== 'true' || p.available) &&
          (!tags?.length || tags.some((t) => p.tags.includes(t))),
      )
      .slice(0, limit);
    for (const old of list.querySelectorAll('[data-zixip-item]')) old.remove();
    for (const product of items) {
      const clone = template.content.firstElementChild?.cloneNode(true);
      if (!(clone instanceof Element)) continue;
      clone.setAttribute('data-zixip-item', product.id);
      fillProduct(clone, product);
      list.append(clone);
    }
  }
  doc.dispatchEvent(new CustomEvent('zixip:products', { detail: products }));
  return products;
}

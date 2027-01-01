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
 *   <script src="/_zixip/sdk/core.js"></script>   (a Zixip-hosted site; elsewhere https://app.zixip.com/api/sdk/core.js)
 *   <script>Zixip.attachProducts()</script>
 *
 * Every filled element gets `data-zixip-available="true|false"` for CSS. Text written in the HTML
 * stays until the products arrive (and if they can't be read), so the page never shows empty.
 * Only browser APIs; does nothing outside a browser.
 */

import { type SiteProduct, type SiteProductsParams, readProductFeed } from './site-product-feed.ts';
export {
  type SiteProduct,
  type SiteProductVariant,
  type SiteProductsParams,
  SITE_PRODUCTS_PATH,
} from './site-product-feed.ts';

/**
 * The workspace's active products, filtered here (the list is small: one request per page load,
 * cached by the browser briefly).
 * @example const items = await Zixip.products({ category: 'Coffee' });
 */
export async function siteProducts(params: SiteProductsParams = {}): Promise<SiteProduct[]> {
  const products = await readProductFeed(params);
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
      el.hidden = !product.image;
      if (product.image) el.src = product.image;
      if (!el.alt) el.alt = product.name;
    } else if (field === 'url' && el instanceof HTMLAnchorElement) {
      el.hidden = !product.url;
      if (product.url) el.href = product.url;
      else el.removeAttribute('href');
    } else if (typeof value === 'string' || typeof value === 'number') {
      el.textContent = String(value);
    }
  }
  const available = String(product.available);
  root.setAttribute('data-zixip-available', available);
  for (const buy of root.querySelectorAll<HTMLElement>('[data-zixip-buy]')) {
    buy.hidden = !product.available || (buy.dataset.zixipField === 'url' && !product.url);
  }
  for (const add of root.querySelectorAll<HTMLButtonElement>('button[data-zixip-add]')) {
    add.disabled = !product.available;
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
  if (!doc.getElementById('zx-products-style')) {
    const style = doc.createElement('style');
    style.id = 'zx-products-style';
    style.textContent =
      ':where([data-zixip-field=image]){display:block;max-width:100%;height:auto;border-radius:.875rem}:where([data-zixip-field=priceText]){font-weight:650;font-variant-numeric:tabular-nums}:where([data-zixip-buy],[data-zixip-add],select[data-zixip-variant]){display:inline-flex;align-items:center;justify-content:center;min-height:2.75rem;max-width:100%;padding:.5rem 1rem;border-radius:.75rem;border:1px solid currentColor;color:inherit;background:transparent;font:inherit;cursor:pointer}:where([data-zixip-sold-out]){font-size:.875rem;font-weight:600}:where([hidden][data-zixip-field],[hidden][data-zixip-buy],[hidden][data-zixip-sold-out]){display:none}';
    doc.head.append(style);
  }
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

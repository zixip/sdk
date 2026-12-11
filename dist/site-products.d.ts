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
export type SiteProduct = Pick<Product, 'id' | 'sku' | 'name' | 'description' | 'price' | 'currency' | 'priceText' | 'category' | 'tags' | 'url' | 'available' | 'attributes'> & {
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
export declare const SITE_PRODUCTS_PATH = "/_zixip/products";
/**
 * The workspace's active products, filtered here (the list is small: one request per page load,
 * cached by the browser briefly).
 * @example const items = await Zixip.products({ category: 'Coffee' });
 */
export declare function siteProducts(params?: SiteProductsParams): Promise<SiteProduct[]>;
/** Puts one product into an element's `data-zixip-field` children (and the element itself). */
export declare function fillProduct(root: Element, product: SiteProduct): void;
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
export declare function attachProducts(options?: AttachProductsOptions): Promise<SiteProduct[]>;

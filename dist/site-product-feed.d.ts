/** The cart also reads inventory, without pulling in the product page DOM renderer. */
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
/** Shared by the cart and product views. Only product views need the search and category filters. */
export declare function readProductFeed(params: Pick<SiteProductsParams, 'origin' | 'fetch'>): Promise<SiteProduct[]>;

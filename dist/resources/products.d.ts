import { type RequestOptions } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';
/** `active`: shown on pages and sites. `draft`: only in the dashboard. `archived`: kept, hidden. */
export type ProductStatus = 'active' | 'draft' | 'archived';
/** A product's QR label: a short link (scans counted) to the product's `url`. */
export interface ProductLabel {
    linkId: string;
    /** `https://{host}/{code}`. */
    url: string;
    /** What to encode in the QR code (`HTTPS://HOST/Q/CODE`); `qrSvg(label.qrText)` draws it. */
    qrText: string | null;
}
export interface Product {
    id: string;
    /** The workspace's own code (unique in it); imports match rows by it. */
    sku: string | null;
    /** Up to 200 characters. */
    name: string;
    /** Up to 2,000 characters, plain text. */
    description: string;
    /** Major units (12.5 = $12.50); null when it has no fixed price. */
    price: number | null;
    /** ISO 4217 (`USD`, `COP`, `EUR`). */
    currency: string;
    /** The price as people read it, in the workspace's language (`$12.50`); '' without a price. */
    priceText: string;
    /** Up to 80 characters; '' for none. */
    category: string;
    /** Up to 20, each up to 40 characters. */
    tags: string[];
    /** An uploaded image (`assets.upload`), or null. */
    imageId: string | null;
    /** The picture on the content domain: it answers while the product is active. */
    imageUrl: string | null;
    /** Where its QR label and "Buy" buttons lead (its page on your site, your shop). */
    url: string | null;
    /** Counting stock: `stock` units on hand, sold out at 0. */
    trackStock: boolean;
    stock: number;
    /** Active, and in stock when stock is counted. */
    available: boolean;
    status: ProductStatus;
    /** Free-form details (`{ Size: 'M', Origin: 'Huila' }`), up to 20 pairs. */
    attributes: Record<string, string>;
    label: ProductLabel | null;
    /** Sizes, colours…: each ordered on its own, with its own SKU, price and stock. [] for none. */
    variants: ProductVariant[];
    createdAt: IsoDateTime;
    updatedAt: IsoDateTime;
}
/** One of a product's variants (up to 50 a product). */
export interface ProductVariant {
    id: string;
    /** What buyers read (`M / Red`). */
    name: string;
    /** `{ Size: 'M', Colour: 'Red' }`, up to 3 options. */
    options: Record<string, string>;
    /** Unique in the workspace, with the products' SKUs. */
    sku: string | null;
    /** Major units; null: the product's price. */
    price: number | null;
    /** Its own price, or the product's, as people read it. */
    priceText: string;
    /** Units on hand (counted when the product counts stock). */
    stock: number;
    available: boolean;
}
/** A variant to keep (with its `id`) or add, in `products.setVariants`. */
export interface ProductVariantInput {
    id?: string;
    options?: Record<string, string>;
    /** Default: the option values joined (`M / Red`). */
    name?: string;
    sku?: string | null;
    /** Major units; null or absent: the product's price. */
    price?: number | null;
    stock?: number;
}
export interface ProductInput {
    name: string;
    /** No spaces, commas or semicolons; up to 64 characters; null removes it. */
    sku?: string | null;
    description?: string;
    /** Major units; null for no fixed price. */
    price?: number | null;
    /** Default `USD`. */
    currency?: string;
    category?: string;
    tags?: string[];
    imageId?: string | null;
    /** http(s) address; null removes it. */
    url?: string | null;
    trackStock?: boolean;
    /** Units on hand (0–10,000,000). Setting it doesn't turn `trackStock` on: `stock.set` does. */
    stock?: number;
    /** Default `active`. */
    status?: ProductStatus;
    attributes?: Record<string, string>;
}
export interface ProductListParams {
    /** Matches name, SKU, description and category. */
    q?: string;
    category?: string;
    /** Default: active and draft. */
    status?: ProductStatus;
    /** Only products that can be bought now. */
    available?: boolean;
    /** Only stock-counted products with this many units or fewer. */
    lowStock?: number;
    /** Page size, 1–200 (default 100). */
    limit?: number;
    cursor?: string;
}
export interface ProductPage extends Page<Product> {
    /** Products the workspace holds and the plan's limit (`products.max`). */
    used: number;
    max: number;
    /** Categories in use, A–Z. */
    categories: string[];
    /** Active products by stock: buyable now, running low (≤ `lowStockAt`), and sold out. */
    counts: {
        available: number;
        low: number;
        soldOut: number;
    };
    lowStockAt: number;
    canWrite: boolean;
}
/** A row for `products.import`: matched by `sku` (updated) or new. Only `name` is required. */
export type ProductImportRow = ProductInput & {
    /**
     * A picture's web address (http/https). The import answers it in `images`; download it with
     * `importImages` (or `setImageFromUrl`). Importing the same address again fetches nothing.
     */
    imageUrl?: string;
};
export interface ProductImportResult {
    created: number;
    updated: number;
    /** Products whose picture to download next (rows with a new `imageUrl`). */
    images: {
        productId: string;
        url: string;
    }[];
}
/** What `importImages` did. */
export interface ProductImagesResult {
    added: number;
    /** Not an image, over 2 MB, or not reachable: `{ productId, url, error }`. */
    failed: {
        productId: string;
        url: string;
        error: string;
    }[];
    /** Left for later: the hour's uploads (100) were used. Call again with these in an hour. */
    left: {
        productId: string;
        url: string;
    }[];
}
/** A problem a CSV import found (nothing is imported while there are any). */
export interface ProductCsvProblem {
    /** 1-based line of the file (the header is line 1). */
    line: number;
    column: string | null;
    message: string;
}
/** `zixip.products`: Inventory. */
export declare class Products extends APIResource {
    #private;
    /**
     * Lists products in name order, 100 per page by default.
     * @example const low = await zixip.products.list({ lowStock: 5 }).toArray();
     */
    list(params?: ProductListParams, options?: RequestOptions): PagePromise<Product, ProductPage>;
    get(productId: string, options?: RequestOptions): Promise<Product>;
    /**
     * Adds a product.
     * @example await zixip.products.create({ name: 'Cold brew 1 L', sku: 'CB-1L', price: 12.5, category: 'Coffee', trackStock: true, stock: 40 });
     */
    create(input: ProductInput, options?: RequestOptions): Promise<Product>;
    /** Changes a product; fields left out stay as they are. */
    update(productId: string, input: Partial<ProductInput>, options?: RequestOptions): Promise<Product>;
    /** Deletes a product. Menus and blocks linked to it keep the text they last showed. */
    delete(productId: string, options?: RequestOptions): Promise<{
        id: string;
        deleted: true;
    }>;
    /**
     * Stock moves (they turn stock counting on). `ConflictError` with `details.stock` when it would
     * go below zero.
     * @example await zixip.products.stock.add(id, -2, 'Sold at the fair');
     * @example await zixip.products.stock.set(id, 120, 'Stocktake');
     */
    readonly stock: {
        /** `delta` units in (+) or out (−). */
        add: (productId: string, delta: number, reason?: string, options?: RequestOptions) => Promise<Product>;
        /** An exact count (after counting the shelf). */
        set: (productId: string, count: number, reason?: string, options?: RequestOptions) => Promise<Product>;
    };
    /**
     * A variant's stock (`variantId` from `product.variants`): units in or out, or an exact count.
     * @example await zixip.products.variantStock(product.id, product.variants[0].id, { delta: -1 });
     */
    variantStock(productId: string, variantId: string, move: {
        delta: number;
        reason?: string;
    } | {
        set: number;
        reason?: string;
    }, options?: RequestOptions): Promise<Product>;
    /**
     * Replaces a product's variants (sizes, colours…), in this order: ones with an `id` are kept
     * and changed, new ones added, the rest removed; `[]` removes them all. Up to 50.
     * @example
     * await zixip.products.setVariants(tee.id, [
     *   { options: { Size: 'S' }, sku: 'TEE-S', stock: 4 },
     *   { options: { Size: 'M' }, sku: 'TEE-M', stock: 6, price: 22 },
     * ]);
     */
    setVariants(productId: string, variants: ProductVariantInput[], options?: RequestOptions): Promise<Product>;
    /**
     * Adds or updates up to 1,000 products at once, matched by `sku`. All or nothing:
     * `ValidationError` with `details.row` names the first bad row.
     * @example await zixip.products.import([{ sku: 'CB-1L', name: 'Cold brew 1 L', price: 12.5 }]);
     */
    import(rows: ProductImportRow[], options?: RequestOptions): Promise<ProductImportResult>;
    /**
     * Imports a spreadsheet's text (CSV; English, Spanish, Shopify and WooCommerce headers).
     * `dryRun` returns the rows as read, without importing. `ValidationError` with
     * `details.problems` ({@link ProductCsvProblem}) when the file has problems.
     */
    importCsv(csv: string, { dryRun }?: {
        dryRun?: boolean;
    }, options?: RequestOptions): Promise<ProductImportResult | {
        dryRun: true;
        rows: ProductImportRow[];
    }>;
    /**
     * Downloads a picture from the web and makes it the product's image (public addresses only,
     * PNG/JPEG/WebP up to 2 MB). Counts as an upload: `RateLimitError` after 100 in an hour.
     * `ValidationError` (`code` 422: `bad_url`, `unreachable`, `not_image`, `too_large`…).
     * @example await zixip.products.setImageFromUrl(id, 'https://cdn.shop.com/mug.jpg');
     */
    setImageFromUrl(productId: string, url: string, options?: RequestOptions): Promise<Product>;
    /**
     * Downloads the pictures an import asked for (`result.images`), a few at a time. Stops at the
     * hourly upload limit and returns what's `left` to try later; never throws for one bad picture.
     * @example const r = await zixip.products.import(rows); await zixip.products.importImages(r.images);
     */
    importImages(images: readonly {
        productId: string;
        url: string;
    }[], { concurrency, onProgress, }?: {
        concurrency?: number;
        onProgress?: (done: number, total: number) => void;
    }, options?: RequestOptions): Promise<ProductImagesResult>;
    /** Every product as CSV (columns `importCsv` reads back). */
    exportCsv(options?: RequestOptions): Promise<string>;
    /**
     * Gives the product a QR label: a short link to its `url` (set one first), counted like any
     * link and editable after printing. Needs `link:write` too. Draw it with
     * `qrSvg(product.label.qrText)`.
     * @example const { label } = await zixip.products.createLabel(id); svg = Zixip.qrSvg(label.qrText);
     */
    createLabel(productId: string, { domainId }?: {
        domainId?: string;
    }, options?: RequestOptions): Promise<Product>;
}

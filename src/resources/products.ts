/**
 * Zixip Inventory: the workspace's products, with prices and stock, in one place. Menus and
 * product blocks on pages link to them and stay in step; hosted sites read them live
 * (`Zixip.products()` in the page, see `site-products.ts`); each product can get a QR label.
 *
 * Reading needs `page:read`; changing needs `page:publish` (a write key). Prices are in the
 * currency's major unit (12.5 = $12.50) and must not have more decimals than the currency uses.
 * Errors: `ValidationError` (`error.field` names the field; imports also give `details.row` or
 * `details.problems`), `ConflictError` (a SKU in use, or stock would go below 0:
 * `details.stock`), `LimitReachedError` (`products.max`: Free 25, Starter 500, Pro 5,000,
 * Business 10,000), `NotFoundError`.
 */
import { RateLimitError, ZixipError } from '../errors.ts';
import { type RequestOptions, path } from '../http.ts';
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
  counts: { available: number; low: number; soldOut: number };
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
  images: { productId: string; url: string }[];
}

/** What `importImages` did. */
export interface ProductImagesResult {
  added: number;
  /** Not an image, over 2 MB, or not reachable: `{ productId, url, error }`. */
  failed: { productId: string; url: string; error: string }[];
  /** Left for later: the hour's uploads (100) were used. Call again with these in an hour. */
  left: { productId: string; url: string }[];
}

/** A problem a CSV import found (nothing is imported while there are any). */
export interface ProductCsvProblem {
  /** 1-based line of the file (the header is line 1). */
  line: number;
  column: string | null;
  message: string;
}

/** `zixip.products`: Inventory. */
export class Products extends APIResource {
  /**
   * Lists products in name order, 100 per page by default.
   * @example const low = await zixip.products.list({ lowStock: 5 }).toArray();
   */
  list(
    params: ProductListParams = {},
    options?: RequestOptions,
  ): PagePromise<Product, ProductPage> {
    return this.paginate<Product, ProductPage>(async (cursor) => {
      const res = await this.getJson<{
        products: Product[];
        nextCursor: string | null;
        used: number;
        max: number;
        categories: string[];
        counts: { available: number; low: number; soldOut: number };
        lowStockAt: number;
        canWrite: boolean;
      }>(
        '/products',
        {
          ...params,
          available: params.available === undefined ? undefined : String(params.available),
          cursor: cursor ?? params.cursor,
        },
        options,
      );
      return {
        data: res.products,
        nextCursor: res.nextCursor,
        hasMore: res.nextCursor !== null,
        used: res.used,
        max: res.max,
        categories: res.categories,
        counts: res.counts,
        lowStockAt: res.lowStockAt,
        canWrite: res.canWrite,
      };
    });
  }

  async get(productId: string, options?: RequestOptions): Promise<Product> {
    const res = await this.getJson<{ product: Product }>(
      path`/products/${productId}`,
      undefined,
      options,
    );
    return res.product;
  }

  /**
   * Adds a product.
   * @example await zixip.products.create({ name: 'Cold brew 1 L', sku: 'CB-1L', price: 12.5, category: 'Coffee', trackStock: true, stock: 40 });
   */
  async create(input: ProductInput, options?: RequestOptions): Promise<Product> {
    const res = await this.send<{ product: Product }>(
      'POST',
      '/products',
      { body: input },
      options,
    );
    return res.product;
  }

  /** Changes a product; fields left out stay as they are. */
  async update(
    productId: string,
    input: Partial<ProductInput>,
    options?: RequestOptions,
  ): Promise<Product> {
    const res = await this.send<{ product: Product }>(
      'PATCH',
      path`/products/${productId}`,
      { body: input },
      options,
    );
    return res.product;
  }

  /** Deletes a product. Menus and blocks linked to it keep the text they last showed. */
  async delete(
    productId: string,
    options?: RequestOptions,
  ): Promise<{ id: string; deleted: true }> {
    const res = await this.send<{ product: { id: string; deleted: true } }>(
      'DELETE',
      path`/products/${productId}`,
      {},
      options,
    );
    return res.product;
  }

  /**
   * Stock moves (they turn stock counting on). `ConflictError` with `details.stock` when it would
   * go below zero.
   * @example await zixip.products.stock.add(id, -2, 'Sold at the fair');
   * @example await zixip.products.stock.set(id, 120, 'Stocktake');
   */
  readonly stock = {
    /** `delta` units in (+) or out (−). */
    add: (productId: string, delta: number, reason?: string, options?: RequestOptions) =>
      this.#stock(productId, { delta, ...(reason ? { reason } : {}) }, options),
    /** An exact count (after counting the shelf). */
    set: (productId: string, count: number, reason?: string, options?: RequestOptions) =>
      this.#stock(productId, { set: count, ...(reason ? { reason } : {}) }, options),
  };

  /**
   * A variant's stock (`variantId` from `product.variants`): units in or out, or an exact count.
   * @example await zixip.products.variantStock(product.id, product.variants[0].id, { delta: -1 });
   */
  variantStock(
    productId: string,
    variantId: string,
    move: { delta: number; reason?: string } | { set: number; reason?: string },
    options?: RequestOptions,
  ): Promise<Product> {
    return this.#stock(productId, { ...move, variantId }, options);
  }

  /**
   * Replaces a product's variants (sizes, colours…), in this order: ones with an `id` are kept
   * and changed, new ones added, the rest removed; `[]` removes them all. Up to 50.
   * @example
   * await zixip.products.setVariants(tee.id, [
   *   { options: { Size: 'S' }, sku: 'TEE-S', stock: 4 },
   *   { options: { Size: 'M' }, sku: 'TEE-M', stock: 6, price: 22 },
   * ]);
   */
  async setVariants(
    productId: string,
    variants: ProductVariantInput[],
    options?: RequestOptions,
  ): Promise<Product> {
    const res = await this.send<{ product: Product }>(
      'PUT',
      path`/products/${productId}/variants`,
      { body: { variants } },
      options,
    );
    return res.product;
  }

  async #stock(productId: string, body: object, options?: RequestOptions): Promise<Product> {
    const res = await this.send<{ product: Product }>(
      'POST',
      path`/products/${productId}/stock`,
      { body },
      options,
    );
    return res.product;
  }

  /**
   * Adds or updates up to 1,000 products at once, matched by `sku`. All or nothing:
   * `ValidationError` with `details.row` names the first bad row.
   * @example await zixip.products.import([{ sku: 'CB-1L', name: 'Cold brew 1 L', price: 12.5 }]);
   */
  async import(rows: ProductImportRow[], options?: RequestOptions): Promise<ProductImportResult> {
    const res = await this.send<{ import: ProductImportResult }>(
      'POST',
      '/products/import',
      { body: { rows } },
      options,
    );
    return res.import;
  }

  /**
   * Imports a spreadsheet's text (CSV; English, Spanish, Shopify and WooCommerce headers).
   * `dryRun` returns the rows as read, without importing. `ValidationError` with
   * `details.problems` ({@link ProductCsvProblem}) when the file has problems.
   */
  async importCsv(
    csv: string,
    { dryRun = false }: { dryRun?: boolean } = {},
    options?: RequestOptions,
  ): Promise<ProductImportResult | { dryRun: true; rows: ProductImportRow[] }> {
    const res = await this.send<
      { import: ProductImportResult } | { dryRun: true; rows: ProductImportRow[] }
    >('POST', '/products/import', { body: { csv, dryRun } }, options);
    return 'import' in res ? res.import : res;
  }

  /**
   * Downloads a picture from the web and makes it the product's image (public addresses only,
   * PNG/JPEG/WebP up to 2 MB). Counts as an upload: `RateLimitError` after 100 in an hour.
   * `ValidationError` (`code` 422: `bad_url`, `unreachable`, `not_image`, `too_large`…).
   * @example await zixip.products.setImageFromUrl(id, 'https://cdn.shop.com/mug.jpg');
   */
  async setImageFromUrl(
    productId: string,
    url: string,
    options?: RequestOptions,
  ): Promise<Product> {
    const res = await this.send<{ product: Product }>(
      'POST',
      path`/products/${productId}/image`,
      { body: { url } },
      options,
    );
    return res.product;
  }

  /**
   * Downloads the pictures an import asked for (`result.images`), a few at a time. Stops at the
   * hourly upload limit and returns what's `left` to try later; never throws for one bad picture.
   * @example const r = await zixip.products.import(rows); await zixip.products.importImages(r.images);
   */
  async importImages(
    images: readonly { productId: string; url: string }[],
    {
      concurrency = 3,
      onProgress,
    }: { concurrency?: number; onProgress?: (done: number, total: number) => void } = {},
    options?: RequestOptions,
  ): Promise<ProductImagesResult> {
    const result: ProductImagesResult = { added: 0, failed: [], left: [] };
    let next = 0;
    let done = 0;
    let limited = false;
    const worker = async () => {
      while (!limited && next < images.length) {
        const job = images[next++]!;
        try {
          await this.setImageFromUrl(job.productId, job.url, options);
          result.added++;
        } catch (error) {
          if (error instanceof RateLimitError) {
            limited = true;
            result.left.push(job);
            continue;
          }
          const code = error instanceof ZixipError ? error.code : 'failed';
          result.failed.push({ ...job, error: code });
        }
        onProgress?.(++done, images.length);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, 6)) }, worker));
    result.left.push(...images.slice(next));
    return result;
  }

  /** Every product as CSV (columns `importCsv` reads back). */
  exportCsv(options?: RequestOptions): Promise<string> {
    return this.send<string>('GET', '/products/export.csv', { responseType: 'text' }, options);
  }

  /**
   * Gives the product a QR label: a short link to its `url` (set one first), counted like any
   * link and editable after printing. Needs `link:write` too. Draw it with
   * `qrSvg(product.label.qrText)`.
   * @example const { label } = await zixip.products.createLabel(id); svg = Zixip.qrSvg(label.qrText);
   */
  async createLabel(
    productId: string,
    { domainId }: { domainId?: string } = {},
    options?: RequestOptions,
  ): Promise<Product> {
    const res = await this.send<{ product: Product }>(
      'POST',
      path`/products/${productId}/label`,
      { body: domainId ? { domainId } : {} },
      options,
    );
    return res.product;
  }
}

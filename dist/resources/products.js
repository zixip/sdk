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
import { RateLimitError, ZixipError } from '../errors.js';
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.products`: Inventory. */
export class Products extends APIResource {
    /**
     * Lists products in name order, 100 per page by default.
     * @example const low = await zixip.products.list({ lowStock: 5 }).toArray();
     */
    list(params = {}, options) {
        return this.paginate(async (cursor) => {
            const res = await this.getJson('/products', {
                ...params,
                available: params.available === undefined ? undefined : String(params.available),
                cursor: cursor ?? params.cursor,
            }, options);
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
    async get(productId, options) {
        const res = await this.getJson(path `/products/${productId}`, undefined, options);
        return res.product;
    }
    /**
     * Adds a product.
     * @example await zixip.products.create({ name: 'Cold brew 1 L', sku: 'CB-1L', price: 12.5, category: 'Coffee', trackStock: true, stock: 40 });
     */
    async create(input, options) {
        const res = await this.send('POST', '/products', { body: input }, options);
        return res.product;
    }
    /** Changes a product; fields left out stay as they are. */
    async update(productId, input, options) {
        const res = await this.send('PATCH', path `/products/${productId}`, { body: input }, options);
        return res.product;
    }
    /** Deletes a product. Menus and blocks linked to it keep the text they last showed. */
    async delete(productId, options) {
        const res = await this.send('DELETE', path `/products/${productId}`, {}, options);
        return res.product;
    }
    /**
     * Stock moves (they turn stock counting on). `ConflictError` with `details.stock` when it would
     * go below zero.
     * @example await zixip.products.stock.add(id, -2, 'Sold at the fair');
     * @example await zixip.products.stock.set(id, 120, 'Stocktake');
     */
    stock = {
        /** `delta` units in (+) or out (−). */
        add: (productId, delta, reason, options) => this.#stock(productId, { delta, ...(reason ? { reason } : {}) }, options),
        /** An exact count (after counting the shelf). */
        set: (productId, count, reason, options) => this.#stock(productId, { set: count, ...(reason ? { reason } : {}) }, options),
    };
    /**
     * A variant's stock (`variantId` from `product.variants`): units in or out, or an exact count.
     * @example await zixip.products.variantStock(product.id, product.variants[0].id, { delta: -1 });
     */
    variantStock(productId, variantId, move, options) {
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
    async setVariants(productId, variants, options) {
        const res = await this.send('PUT', path `/products/${productId}/variants`, { body: { variants } }, options);
        return res.product;
    }
    async #stock(productId, body, options) {
        const res = await this.send('POST', path `/products/${productId}/stock`, { body }, options);
        return res.product;
    }
    /**
     * Adds or updates up to 1,000 products at once, matched by `sku`. All or nothing:
     * `ValidationError` with `details.row` names the first bad row.
     * @example await zixip.products.import([{ sku: 'CB-1L', name: 'Cold brew 1 L', price: 12.5 }]);
     */
    async import(rows, options) {
        const res = await this.send('POST', '/products/import', { body: { rows } }, options);
        return res.import;
    }
    /**
     * Imports a spreadsheet's text (CSV; English, Spanish, Shopify and WooCommerce headers).
     * `dryRun` returns the rows as read, without importing. `ValidationError` with
     * `details.problems` ({@link ProductCsvProblem}) when the file has problems.
     */
    async importCsv(csv, { dryRun = false } = {}, options) {
        const res = await this.send('POST', '/products/import', { body: { csv, dryRun } }, options);
        return 'import' in res ? res.import : res;
    }
    /**
     * Downloads a picture from the web and makes it the product's image (public addresses only,
     * PNG/JPEG/WebP up to 2 MB). Counts as an upload: `RateLimitError` after 100 in an hour.
     * `ValidationError` (`code` 422: `bad_url`, `unreachable`, `not_image`, `too_large`…).
     * @example await zixip.products.setImageFromUrl(id, 'https://cdn.shop.com/mug.jpg');
     */
    async setImageFromUrl(productId, url, options) {
        const res = await this.send('POST', path `/products/${productId}/image`, { body: { url } }, options);
        return res.product;
    }
    /**
     * Downloads the pictures an import asked for (`result.images`), a few at a time. Stops at the
     * hourly upload limit and returns what's `left` to try later; never throws for one bad picture.
     * @example const r = await zixip.products.import(rows); await zixip.products.importImages(r.images);
     */
    async importImages(images, { concurrency = 3, onProgress, } = {}, options) {
        const result = { added: 0, failed: [], left: [] };
        let next = 0;
        let done = 0;
        let limited = false;
        const worker = async () => {
            while (!limited && next < images.length) {
                const job = images[next++];
                try {
                    await this.setImageFromUrl(job.productId, job.url, options);
                    result.added++;
                }
                catch (error) {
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
    exportCsv(options) {
        return this.send('GET', '/products/export.csv', { responseType: 'text' }, options);
    }
    /**
     * Gives the product a QR label: a short link to its `url` (set one first), counted like any
     * link and editable after printing. Needs `link:write` too. Draw it with
     * `qrSvg(product.label.qrText)`.
     * @example const { label } = await zixip.products.createLabel(id); svg = Zixip.qrSvg(label.qrText);
     */
    async createLabel(productId, { domainId } = {}, options) {
        const res = await this.send('POST', path `/products/${productId}/label`, { body: domainId ? { domainId } : {} }, options);
        return res.product;
    }
}
//# sourceMappingURL=products.js.map
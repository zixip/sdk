/**
 * An Untura partner's tag inventory (partners.untura.co): batches, their tags, pre-assigning
 * tags to buyers and pointing self-managed tags somewhere. Needs `inventory:read` /
 * `inventory:assign` (partner members); `setDestination` needs `link:publish`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
const TAGS_PAGE = 100;
/** `zixip.inventory`. Untura partner session. */
export class Inventory extends APIResource {
    /** The partner's batches, newest first. */
    async list(options) {
        const res = await this.getJson('/inventory', undefined, options);
        return res.batches;
    }
    /**
     * A batch's tags, 100 per page. `nextCursor` is the next page number as a string.
     * @example const tags = await zixip.inventory.tags(batchId).toArray();
     */
    tags(batchId, params = {}, options) {
        return this.paginate(async (cursor) => {
            const page = cursor === undefined ? (params.page ?? 0) : Number(cursor);
            const res = await this.getJson(path `/inventory/${batchId}`, { page }, options);
            const hasMore = (page + 1) * TAGS_PAGE < res.total;
            return {
                data: res.tags,
                nextCursor: hasMore ? String(page + 1) : null,
                hasMore,
                total: res.total,
                page,
            };
        });
    }
    /** Pre-assigns tags to a buyer and emails them an invitation to claim them. */
    assign(input, options) {
        return this.send('POST', '/inventory/assign', { body: input }, options);
    }
    /** Points self-managed tags at a destination (each tag gets its own link the first time). */
    setDestination(input, options) {
        return this.send('PUT', '/inventory/destination', { body: input }, options);
    }
}
//# sourceMappingURL=inventory.js.map
/**
 * CRM deals: the sales pipeline (lead → qualified → proposal → negotiation → won / lost). Reading
 * needs `lead:read`; changing needs `lead:write` (a write key). Every write resolves to the deal
 * as it is now. Values are in the currency's major unit (1250.5 = $1,250.50).
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.deals`. */
export class Deals extends APIResource {
    /**
     * Lists deals, most recently moved first, 100 per page by default.
     * @example const open = await zixip.deals.list({ stage: 'open' }).toArray();
     */
    list(params = {}, options) {
        return this.paginate(async (cursor) => {
            const res = await this.getJson('/deals', { ...params, cursor: cursor ?? params.cursor }, options);
            return {
                data: res.deals,
                nextCursor: res.nextCursor,
                hasMore: res.nextCursor !== null,
                canWrite: res.canWrite,
            };
        });
    }
    /** Per stage: count and value per currency (raw and weighted), plus the last 30 days. */
    pipeline(params = {}, options) {
        return this.getJson('/deals/pipeline', params, options);
    }
    /** One deal and its tasks (all of them, up to 200). */
    /**
     * Every deal as CSV (UTF-8 with a byte-order mark, formula-safe cells).
     * @example await Bun.write('deals.csv', await zixip.deals.exportCsv());
     */
    exportCsv(options) {
        return this.send('GET', '/deals/export.csv', { responseType: 'text' }, options);
    }
    get(dealId, options) {
        return this.getJson(path `/deals/${dealId}`, undefined, options);
    }
    /**
     * Opens a deal.
     * @example const deal = await zixip.deals.create({ title: '200 NFC cards', value: 1800, currency: 'USD', contactId });
     */
    async create(input, options) {
        const res = await this.send('POST', '/deals', { body: input }, options);
        return res.deal;
    }
    /** Changes a deal. */
    async update(dealId, input, options) {
        const res = await this.send('PATCH', path `/deals/${dealId}`, { body: input }, options);
        return res.deal;
    }
    /**
     * Moves a deal to a stage (the board's drag and drop). Winning it wins the contact.
     * @example await zixip.deals.move(dealId, 'proposal');
     */
    async move(dealId, stage, extra = {}, options) {
        const res = await this.send('PUT', path `/deals/${dealId}/stage`, { body: { stage, ...extra } }, options);
        return res.deal;
    }
    /** Marks a deal won. */
    win(dealId, options) {
        return this.move(dealId, 'won', {}, options);
    }
    /** Marks a deal lost, with why (kept on the deal and the timeline). */
    lose(dealId, reason, options) {
        return this.move(dealId, 'lost', reason === undefined ? {} : { lostReason: reason }, options);
    }
    /** Deletes a deal. */
    async delete(dealId, options) {
        const res = await this.send('DELETE', path `/deals/${dealId}`, {}, options);
        return res.deal;
    }
}
//# sourceMappingURL=deals.js.map
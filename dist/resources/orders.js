/**
 * Zixip Sales: orders placed on a shop block (a page fed live from Inventory) or a site's cart.
 * Each order is what the buyer put in the cart, handed to you on WhatsApp, your own checkout page
 * or email, or paid online on your own Stripe account (`channel: 'online'`: the money goes to you;
 * Zixip never holds it). Move it as it happens: `confirmed` takes counted stock out of Inventory,
 * `paid` too (if it wasn't confirmed yet), `cancelled` or back to `new` puts it back. Online orders
 * follow their payment: paid (stock out), refunded in full (cancelled, stock back), or never paid.
 *
 * Orders hold the buyer's details: reading needs `lead:read`, moving them `lead:write`.
 * Errors: `ConflictError` (confirming when stock ran out: `details.productId`, `details.stock`),
 * `NotFoundError`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.orders`: Sales from shop pages. */
export class Orders extends APIResource {
    /**
     * Orders, newest first.
     * @example const fresh = await zixip.orders.list({ status: 'new' }).toArray();
     */
    list(params = {}, options) {
        return this.paginate(async (cursor) => {
            const res = await this.getJson('/orders', { ...params, cursor: cursor ?? params.cursor }, options);
            return {
                data: res.orders,
                nextCursor: res.nextCursor,
                hasMore: res.nextCursor !== null,
                canWrite: res.canWrite,
            };
        });
    }
    /**
     * Every order, newest first, as CSV (UTF-8 with a byte-order mark, formula-safe cells).
     * @example await Bun.write('orders.csv', await zixip.orders.exportCsv());
     */
    exportCsv(options) {
        return this.send('GET', '/orders/export.csv', { responseType: 'text' }, options);
    }
    async get(orderId, options) {
        const res = await this.getJson(path `/orders/${orderId}`, undefined, options);
        return res.order;
    }
    /**
     * Sales since a date (default: 30 days), optionally for one shop page.
     * @example const { revenue } = await zixip.orders.summary({ days: 7 });
     */
    async summary(params = {}, options) {
        const res = await this.getJson('/orders/summary', params, options);
        return res.summary;
    }
    /**
     * Moves an order. `confirmed` and `paid` take counted stock out of Inventory; `cancelled` and
     * `new` put it back.
     * @example await zixip.orders.setStatus(order.id, 'confirmed');
     */
    async setStatus(orderId, status, options) {
        const res = await this.send('POST', path `/orders/${orderId}/status`, { body: { status } }, options);
        return res.order;
    }
}
//# sourceMappingURL=orders.js.map
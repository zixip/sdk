/**
 * How your workspace sells (ADR-0022), for every shop on your pages and your sites' carts:
 * online payment on your own Stripe account (buyers pay you directly; Zixip never holds the money
 * and takes no fee), delivery with its fee, pickup, and discount codes.
 *
 * Reading needs `page:read`; changing settings and coupons `page:publish`. Connecting Stripe is
 * the owner's, signed in, in the dashboard (Sales → Payments): it decides where buyers' money goes.
 * Online payments are on Starter and up (`EntitlementError` otherwise); coupons count toward
 * `coupons.max`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.shop`: payments, delivery, pickup and coupons for your shops. */
export class Shop extends APIResource {
    /** @example const { online, delivery } = await zixip.shop.settings(); */
    async settings(options) {
        const res = await this.getJson('/shop/settings', undefined, options);
        return res.settings;
    }
    /**
     * Changes the settings given. Turning `online` on needs Stripe connected (`ConflictError`
     * otherwise) and Starter or up.
     * @example await zixip.shop.updateSettings({ delivery: true, deliveryFee: 5, deliveryCurrency: 'USD', pickup: true, pickupNote: 'Calle 10 #5-20, 9am–6pm' });
     */
    async updateSettings(input, options) {
        const res = await this.send('PUT', '/shop/settings', { body: input }, options);
        return res.settings;
    }
    /** Whether payments can be taken online and the connected Stripe account. */
    async payments(options) {
        const res = await this.getJson('/payments', undefined, options);
        return res.payments;
    }
    coupons = {
        /** @example const { coupons } = await zixip.shop.coupons.list(); */
        list: (options) => this.getJson('/coupons', undefined, options),
        /**
         * @example await zixip.shop.coupons.create({ code: 'SPRING', kind: 'percent', percent: 15, maxUses: 100 });
         * @example await zixip.shop.coupons.create({ code: 'WELCOME5', kind: 'fixed', amount: 5, currency: 'USD' });
         */
        create: async (input, options) => (await this.send('POST', '/coupons', { body: input }, options)).coupon,
        update: async (couponId, input, options) => (await this.send('PATCH', path `/coupons/${couponId}`, { body: input }, options)).coupon,
        /** Orders that used it keep its code. */
        delete: async (couponId, options) => {
            await this.send('DELETE', path `/coupons/${couponId}`, {}, options);
        },
    };
}
//# sourceMappingURL=shop.js.map
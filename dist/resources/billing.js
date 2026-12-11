/**
 * The workspace's plan and subscription (Zixip). Reading needs `billing:read`, checkout and the
 * portal `billing:manage`: signed-in owners only, never an API key.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.billing`. Signed-in session only. */
export class Billing extends APIResource {
    /** The plan, subscription, usage against limits and prices. */
    get(options) {
        return this.getJson('/billing', undefined, options);
    }
    /**
     * A hosted checkout for a paid plan: send the person to `url`. `ConflictError` (`subscribed`)
     * when the workspace already pays (use `portal` to change plan), 503 `billing_unavailable` when
     * this server has no checkout, `PermissionError` for API keys.
     */
    checkout(input, options) {
        return this.send('POST', '/billing/checkout', { body: input }, options);
    }
    /**
     * How many units of an add-on the workspace has (0 removes it). It applies at once and is
     * charged with the plan at the end of the month. Only on a paid plan (`EntitlementError`,
     * `reason` `no_plan`), only add-ons in `addOnsForSale` (503 `billing_unavailable` otherwise),
     * owners only (`billing:manage`).
     * @example await zixip.billing.setAddOn('bookings', 1); // +1,000 bookings a month
     */
    setAddOn(addOn, units, options) {
        return this.send('PUT', path `/billing/add-ons/${addOn}`, { body: { units } }, options);
    }
    /** The customer portal (change plan, card, cancel, invoices): send the person to `url`. */
    portal(options) {
        return this.send('POST', '/billing/portal', {}, options);
    }
}
//# sourceMappingURL=billing.js.map
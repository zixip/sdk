/**
 * Zixip Bookings: appointments people book on a page's booking block or a hosted site, and the
 * setup behind them: services (a duration, a buffer after, an optional price shown), staff with
 * weekly hours and dated exceptions, and settings (time zone, how far ahead, minimum notice,
 * whether bookings confirm themselves, the reminder). Open times are worked out from the setup and
 * the bookings already made, so two people can never take the same time.
 *
 * Bookings hold customers' details: reading needs `lead:read`; booking, moving, cancelling and the
 * setup need `lead:write`. Errors: `ConflictError` (`details.reason`: `taken` when the time isn't
 * free, `status` for a booking that can't change), `LimitError` (`bookings.services.max`,
 * `bookings.staff.max`, `bookings.monthly_max`), `NotFoundError`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.bookings`: appointments and the booking setup. */
export class Bookings extends APIResource {
    /**
     * Bookings: upcoming (soonest first) by default.
     * @example const today = await zixip.bookings.list({ from, to }).toArray();
     */
    list(params = {}, options) {
        return this.paginate(async (cursor) => {
            const res = await this.getJson('/bookings', { ...params, cursor: cursor ?? params.cursor }, options);
            return {
                data: res.bookings,
                nextCursor: res.nextCursor,
                hasMore: res.nextCursor !== null,
                canWrite: res.canWrite,
            };
        });
    }
    async get(bookingId, options) {
        const res = await this.getJson(path `/bookings/${bookingId}`, undefined, options);
        return res.booking;
    }
    /**
     * Books for a customer. The team may book any time that doesn't double-book someone (outside
     * the open hours too); the customer gets the confirmation email when an email is given.
     * @example await zixip.bookings.create({ serviceId, start: '2026-12-10T15:00:00Z', name: 'Ana', email: 'ana@example.com' });
     */
    async create(params, options) {
        const res = await this.send('POST', '/bookings', { body: params }, options);
        return res.booking;
    }
    /** Confirms a pending booking (the customer is emailed), or marks a past one a no-show. */
    async setStatus(bookingId, status, options) {
        const res = await this.send('POST', path `/bookings/${bookingId}/status`, { body: { status } }, options);
        return res.booking;
    }
    /** Moves a booking (and, optionally, to someone else). The customer is emailed. */
    async reschedule(bookingId, params, options) {
        const res = await this.send('POST', path `/bookings/${bookingId}/reschedule`, { body: params }, options);
        return res.booking;
    }
    /** Cancels a booking. The customer is emailed (when it hasn't happened yet). */
    async cancel(bookingId, params = {}, options) {
        const res = await this.send('POST', path `/bookings/${bookingId}/cancel`, { body: params }, options);
        return res.booking;
    }
    /**
     * Open times for a service, from a day (the workspace's zone) for up to 31 days.
     * @example const { days } = await zixip.bookings.slots({ serviceId, from: '2026-12-10', days: 7 });
     */
    async slots(params, options) {
        return this.getJson('/bookings/slots', params, options);
    }
    /** Settings, services, staff and what the plan allows. */
    async setup(options) {
        const res = await this.getJson('/bookings/setup', undefined, options);
        return res.setup;
    }
    async updateSettings(params, options) {
        const res = await this.send('PATCH', '/bookings/settings', { body: params }, options);
        return res.setup;
    }
    async createService(params, options) {
        const res = await this.send('POST', '/bookings/services', { body: params }, options);
        return res.service;
    }
    /** Changes a service; `status: 'archived'` stops new bookings of it (past ones stay). */
    async updateService(serviceId, params, options) {
        const res = await this.send('PATCH', path `/bookings/services/${serviceId}`, { body: params }, options);
        return res.service;
    }
    async createStaff(params, options) {
        const res = await this.send('POST', '/bookings/staff', { body: params }, options);
        return res.staff;
    }
    /** Changes someone's hours, exceptions or name; `status: 'archived'` stops new bookings. */
    async updateStaff(staffId, params, options) {
        const res = await this.send('PATCH', path `/bookings/staff/${staffId}`, { body: params }, options);
        return res.staff;
    }
}
//# sourceMappingURL=bookings.js.map
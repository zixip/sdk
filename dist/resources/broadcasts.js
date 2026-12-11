/**
 * Newsletters (`zixip.broadcasts`): one email sent to every subscribed contact in an audience
 * (tags, stages, sources). Write a draft, check its audience, send a test to yourself, then send it
 * now or at a time. Needs `mail:broadcast` to write and send (Owners and Admins, and write keys);
 * `lead:read` to read. Only contacts with `marketingStatus: 'subscribed'` get newsletters.
 *
 * The body is plain text with a small safe subset: `# ` headings, `- ` bullets, `**bold**`,
 * `[text](https://…)` links (alone on a line: a button) and `{{first_name}}`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
import { toIso } from '../types.js';
/** `zixip.broadcasts`. */
export class Broadcasts extends APIResource {
    /** Newsletters, newest first. Await for the first page or iterate for all. */
    list(options) {
        return this.paginate(async (cursor) => {
            const res = await this.getJson('/broadcasts', { cursor: cursor ?? undefined }, options);
            return { data: res.broadcasts, nextCursor: res.next, hasMore: res.next !== null };
        });
    }
    async get(broadcastId, options) {
        const res = await this.getJson(path `/broadcasts/${broadcastId}`, undefined, options);
        return res.broadcast;
    }
    /**
     * Starts a draft.
     * @example
     * const draft = await zixip.broadcasts.create({
     *   subject: 'December news', body: 'Hi {{first_name}},\n\nWe open late on Fridays now.',
     *   audience: { tags: ['regulars'] },
     * });
     */
    async create(input = {}, options) {
        const res = await this.send('POST', '/broadcasts', { body: input }, options);
        return res.broadcast;
    }
    /** Changes a draft (scheduled ones: `cancel` first). */
    async update(broadcastId, input, options) {
        const res = await this.send('PATCH', path `/broadcasts/${broadcastId}`, { body: input }, options);
        return res.broadcast;
    }
    async delete(broadcastId, options) {
        const res = await this.send('DELETE', path `/broadcasts/${broadcastId}`, {}, options);
        return res.broadcast;
    }
    /** How many subscribed contacts an audience reaches now. */
    async audience(audience, options) {
        const res = await this.send('POST', '/broadcasts/audience', { body: { audience } }, options);
        return res.audience;
    }
    /**
     * Sends it now, or at `at` (up to 60 days ahead). Refused when the audience is bigger than
     * what's left of the month's newsletter emails.
     * @example await zixip.broadcasts.start(draft.id, { at: '2026-12-15T14:00:00Z' });
     */
    async start(broadcastId, params = {}, options) {
        const res = await this.send('POST', path `/broadcasts/${broadcastId}/send`, { body: params.at ? { at: toIso(params.at) } : {} }, options);
        return res.broadcast;
    }
    /** Scheduled: back to a draft. Sending: stops (the rest is never sent). */
    async cancel(broadcastId, options) {
        const res = await this.send('POST', path `/broadcasts/${broadcastId}/cancel`, {}, options);
        return res.broadcast;
    }
    /** A test copy to the signed-in person (not available to API keys; 10 a day). */
    async test(broadcastId, options) {
        const res = await this.send('POST', path `/broadcasts/${broadcastId}/test`, {}, options);
        return res.test;
    }
    /** Limits, usage, senders and settings. */
    async setup(options) {
        const res = await this.getJson('/broadcasts/setup', undefined, options);
        return res.setup;
    }
    /** The postal address every newsletter carries (required) and its accent color (`#rrggbb`). */
    async updateSettings(settings, options) {
        const res = await this.send('PATCH', '/newsletter-settings', { body: settings }, options);
        return res.settings;
    }
}
//# sourceMappingURL=broadcasts.js.map
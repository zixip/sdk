import { APIResource } from '../resource.js';
/** `zixip.inbox`. */
export class Inbox extends APIResource {
    /** Newest activity first, 50 per page. */
    list(params = {}, options) {
        return this.paginate(async (cursor) => {
            const res = await this.getJson('/inbox', { ...params, cursor: cursor ?? params.cursor }, options);
            return {
                data: res.threads,
                nextCursor: res.next,
                hasMore: res.next !== null,
                counts: res.counts,
                canWrite: res.canWrite,
            };
        });
    }
    /** Assigns conversations to a teammate who can see contacts (null unassigns). */
    async assign(threadIds, assigneeUserId, options) {
        const res = await this.send('POST', '/inbox/assign', { body: { threadIds, assigneeUserId } }, options);
        return res.inbox;
    }
    /** Marks conversations done, or open again. */
    async setStatus(threadIds, status, options) {
        const res = await this.send('POST', '/inbox/status', { body: { threadIds, status } }, options);
        return res.inbox;
    }
}
//# sourceMappingURL=inbox.js.map
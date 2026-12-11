/**
 * CRM tasks and follow-ups: what the team has to do next, about a contact or a deal. Reading
 * needs `lead:read`; changing needs `lead:write` (a write key). Every write resolves to the task
 * as it is now.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.tasks`. */
export class Tasks extends APIResource {
    /**
     * Lists tasks, 50 per page by default. Open views sort soonest due first; `done` latest first.
     * @example
     * for await (const task of zixip.tasks.list({ view: 'overdue' })) console.log(task.title);
     */
    list(params = {}, options) {
        return this.paginate(async (cursor) => {
            const res = await this.getJson('/tasks', { ...params, cursor: cursor ?? params.cursor }, options);
            return {
                data: res.tasks,
                nextCursor: res.nextCursor,
                hasMore: res.nextCursor !== null,
                view: res.view,
                canWrite: res.canWrite,
            };
        });
    }
    /** Open tasks per bucket and done in the last 7 days. */
    async counts(params = {}, options) {
        const res = await this.getJson('/tasks/counts', params, options);
        return res.counts;
    }
    /** One task. */
    /**
     * Every task, open and done, as CSV (UTF-8 with a byte-order mark, formula-safe cells).
     * @example await Bun.write('tasks.csv', await zixip.tasks.exportCsv());
     */
    exportCsv(options) {
        return this.send('GET', '/tasks/export.csv', { responseType: 'text' }, options);
    }
    async get(taskId, options) {
        const res = await this.getJson(path `/tasks/${taskId}`, undefined, options);
        return res.task;
    }
    /**
     * Creates a task.
     * @example
     * const task = await zixip.tasks.create({ title: 'Send the quote', contactId, dueAt: new Date('2026-12-04T15:00:00Z') });
     */
    async create(input, options) {
        const res = await this.send('POST', '/tasks', { body: input }, options);
        return res.task;
    }
    /** Changes a task. Moving its due date or reminder re-arms the reminder email. */
    async update(taskId, input, options) {
        const res = await this.send('PATCH', path `/tasks/${taskId}`, { body: input }, options);
        return res.task;
    }
    /**
     * Marks a task done, optionally with an outcome and the next follow-up.
     * @example
     * const { followUp } = await zixip.tasks.complete(taskId, {
     *   outcome: 'Sent the quote',
     *   followUp: { title: 'Ask about the quote', dueAt: '2026-12-09T15:00:00Z' },
     * });
     */
    complete(taskId, input = {}, options) {
        return this.send('POST', path `/tasks/${taskId}/complete`, { body: { ...input, done: true } }, options);
    }
    /** Opens a done task again. */
    async reopen(taskId, options) {
        const res = await this.send('POST', path `/tasks/${taskId}/complete`, { body: { done: false } }, options);
        return res.task;
    }
    /** Deletes a task. */
    async delete(taskId, options) {
        const res = await this.send('DELETE', path `/tasks/${taskId}`, {}, options);
        return res.task;
    }
}
/** `zixip.crm`: CRM-wide lookups. */
export class Crm extends APIResource {
    /** Teammates who can be assigned tasks and own deals, and the caller's user id (null for a key). */
    members(options) {
        return this.getJson('/crm/members', undefined, options);
    }
}
//# sourceMappingURL=tasks.js.map
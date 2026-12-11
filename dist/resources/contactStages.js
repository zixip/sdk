/**
 * The pipeline's stages (`zixip.contactStages`): every workspace starts with `new`, `contacted`,
 * `qualified`, `won` and `lost`, and may rename, reorder, add and archive them. A contact's
 * `stage` is a stage `key`. Reading needs `lead:read`; changing needs `crm:manage`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.contactStages`. */
export class ContactStages extends APIResource {
    /** Active stages in board order; `archived: true` adds archived ones at the end. */
    async list(params = {}, options) {
        return this.getJson('/contact-stages', params.archived ? { archived: '1' } : undefined, options);
    }
    /**
     * Adds a stage (its key is made from the label), at the end or before another stage.
     * @example await zixip.contactStages.create({ label: 'Proposal sent', before: 'won' });
     */
    async create(input, options) {
        const res = await this.send('POST', '/contact-stages', { body: input }, options);
        return res.stage;
    }
    /** Renames a stage ('' puts a built-in one back to its own name) or changes its kind. */
    async update(key, input, options) {
        const res = await this.send('PATCH', path `/contact-stages/${key}`, { body: input }, options);
        return res.stage;
    }
    /** Puts every active stage in this order. */
    async reorder(keys, options) {
        const res = await this.send('PUT', '/contact-stages/order', { body: { keys } }, options);
        return res.stages;
    }
    /** Archives a stage; its contacts move to `moveTo` (required when it has any). */
    async archive(key, params = {}, options) {
        const res = await this.send('POST', path `/contact-stages/${key}/archive`, { body: params }, options);
        return res.stage;
    }
    async restore(key, options) {
        const res = await this.send('POST', path `/contact-stages/${key}/restore`, {}, options);
        return res.stage;
    }
}
//# sourceMappingURL=contactStages.js.map
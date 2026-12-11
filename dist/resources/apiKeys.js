/**
 * API keys. Managing keys needs `apikey:manage`, which only signed-in owners and admins have:
 * an API key can't list, create or revoke keys. Use these from your own signed-in app.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.apiKeys`. Signed-in session only. */
export class ApiKeys extends APIResource {
    /** Live keys, newest first, and what keys can do on this plan. */
    list(options) {
        return this.getJson('/api-keys', undefined, options);
    }
    /** Creates a key. The response holds the token: the one time anyone sees it. */
    async create(input, options) {
        const res = await this.send('POST', '/api-keys', { body: input }, options);
        return res.key;
    }
    /** Renames a key (the token never changes). */
    async rename(keyId, name, options) {
        const res = await this.send('PATCH', path `/api-keys/${keyId}`, { body: { name } }, options);
        return res.key;
    }
    /** Revokes a key at once. */
    async revoke(keyId, options) {
        const res = await this.send('DELETE', path `/api-keys/${keyId}`, {}, options);
        return res.key;
    }
}
//# sourceMappingURL=apiKeys.js.map
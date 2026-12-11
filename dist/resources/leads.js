import { APIResource } from '../resource.js';
export class Leads extends APIResource {
    /**
     * The newest form messages and contact exchanges across every page (the dashboard's inbox),
     * newest first. `limit` 1–100 (default 20). Needs `lead:read`.
     * @example const latest = await zixip.leads.list({ limit: 50 });
     */
    async list(params = {}, options) {
        const res = await this.getJson('/leads', params, options);
        return res.leads;
    }
    /**
     * Adds a lead from a website form (`POST /capture`, the key's own workspace: no org lookup).
     * Rate limited per visitor; a key locked to websites only works from those sites' pages.
     * @example
     * const zixip = new Zixip({ apiKey: 'zx_pub_…' });
     * await zixip.leads.capture({ name: 'Ana', email: 'ana@example.com', message: 'Hi!' });
     */
    async capture(input, options) {
        const { files = [], ...rest } = input;
        // With files: multipart, the rest as JSON in `payload` and one `file:{label}` part per file.
        let send = { body: rest };
        if (files.length > 0) {
            const form = new FormData();
            form.set('payload', JSON.stringify(rest));
            for (const f of files) {
                const name = f.name ?? ('name' in f.file && typeof f.file.name === 'string' ? f.file.name : 'file');
                form.append(`file:${f.label}`, f.file, name);
            }
            send = { rawBody: form };
        }
        const res = await this.core.http.request({ method: 'POST', path: '/capture', ...send }, options);
        return res.capture;
    }
}
//# sourceMappingURL=leads.js.map
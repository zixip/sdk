/**
 * "Export everything": a ZIP of the workspace's data (CSV and JSON: contacts, deals, tasks,
 * orders, form responses, products, links, pages, sites, team, daily analytics). Built in the
 * background; download it within 2 days. Needs what a read key holds (`link:read`, `page:read`,
 * `lead:read`, `analytics:read`); teammates' emails go in only for someone who manages the team,
 * so a key's export lists names and roles. One at a time per workspace, up to 10 a day.
 *
 * Single areas download directly: `contacts.exportCsv()`, `deals.exportCsv()`,
 * `tasks.exportCsv()`, `orders.exportCsv()`, `pages.export(id)`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** `zixip.exports`: the whole workspace as one ZIP. */
export class Exports extends APIResource {
    /**
     * Asks for an export; answers the one in progress if there is one.
     * @example const job = await zixip.exports.create();
     */
    async create(options) {
        const res = await this.send('POST', '/exports', { autoIdempotencyKey: true }, options);
        return res.export;
    }
    /** The workspace's recent exports, newest first. */
    async list(options) {
        return (await this.getJson('/exports', undefined, options))
            .exports;
    }
    async get(exportId, options) {
        const res = await this.getJson(path `/exports/${exportId}`, undefined, options);
        return res.export;
    }
    /**
     * The ZIP's bytes (status `ready`).
     * @example await Bun.write('zixip.zip', await zixip.exports.download(job.id));
     */
    download(exportId, options) {
        return this.send('GET', path `/exports/${exportId}/download`, { responseType: 'bytes' }, options);
    }
    /**
     * Asks for an export, waits until it's built (checking every `intervalMs`, 2 s by default, for
     * up to `timeoutMs`, 10 min) and downloads it.
     * @example const zip = await zixip.exports.createAndDownload();
     */
    async createAndDownload(params = {}, options) {
        const interval = params.intervalMs ?? 2000;
        const deadline = Date.now() + (params.timeoutMs ?? 10 * 60_000);
        let job = await this.create(options);
        while (job.status === 'pending' || job.status === 'running') {
            if (Date.now() > deadline)
                throw new Error(`Export ${job.id} is still ${job.status}`);
            await sleep(interval);
            job = await this.get(job.id, options);
        }
        if (job.status !== 'ready')
            throw new Error(`Export ${job.id} ${job.status}`);
        return this.download(job.id, options);
    }
}
//# sourceMappingURL=exports.js.map
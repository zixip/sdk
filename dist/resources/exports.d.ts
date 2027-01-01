/**
 * "Export everything": a ZIP of the workspace's data (CSV and JSON: contacts, deals, tasks,
 * orders, form responses, products, links, pages, sites, team, daily analytics). Built in the
 * background; download it within 2 days. Needs what a read key holds (`link:read`, `page:read`,
 * `lead:read`, `analytics:read`); teammates' emails go in only for someone who manages the team,
 * so a key's export lists names and roles. Private records and photos are only in manager exports from the dashboard. One at a time per workspace, up to 10 a day.
 *
 * Single areas download directly: `contacts.exportCsv()`, `deals.exportCsv()`,
 * `tasks.exportCsv()`, `orders.exportCsv()`, `pages.export(id)`.
 */
import { type RequestOptions } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';
export interface WorkspaceExport {
    id: string;
    /** `expired` once its 2 days are over (ask for a new one). */
    status: 'pending' | 'running' | 'ready' | 'failed' | 'expired';
    /** The ZIP's size once ready. */
    bytes: number | null;
    /** Rows per part: `{ contacts: 120, deals: 8, … }`. */
    summary: Record<string, number> | null;
    createdAt: IsoDateTime;
    finishedAt: IsoDateTime | null;
    expiresAt: IsoDateTime | null;
}
/** `zixip.exports`: the whole workspace as one ZIP. */
export declare class Exports extends APIResource {
    /**
     * Asks for an export; answers the one in progress if there is one.
     * @example const job = await zixip.exports.create();
     */
    create(options?: RequestOptions): Promise<WorkspaceExport>;
    /** The workspace's recent exports, newest first. */
    list(options?: RequestOptions): Promise<WorkspaceExport[]>;
    get(exportId: string, options?: RequestOptions): Promise<WorkspaceExport>;
    /**
     * The ZIP's bytes (status `ready`).
     * @example await Bun.write('zixip.zip', await zixip.exports.download(job.id));
     */
    download(exportId: string, options?: RequestOptions): Promise<Uint8Array>;
    /**
     * Asks for an export, waits until it's built (checking every `intervalMs`, 2 s by default, for
     * up to `timeoutMs`, 10 min) and downloads it.
     * @example const zip = await zixip.exports.createAndDownload();
     */
    createAndDownload(params?: {
        intervalMs?: number;
        timeoutMs?: number;
    }, options?: RequestOptions): Promise<Uint8Array>;
}

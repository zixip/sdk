/**
 * The pipeline's stages (`zixip.contactStages`): every workspace starts with `new`, `contacted`,
 * `qualified`, `won` and `lost`, and may rename, reorder, add and archive them. A contact's
 * `stage` is a stage `key`. Reading needs `lead:read`; changing needs `crm:manage`.
 */
import { type RequestOptions } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { ContactStage } from './contacts.ts';
export type ContactStageKind = 'open' | 'won' | 'lost';
export interface ContactStageInfo {
    key: ContactStage;
    /** '' on a built-in stage the workspace didn't rename (show your own name for `key`). */
    label: string;
    kind: ContactStageKind;
    position: number;
    builtIn: boolean;
    archived: boolean;
}
/** `zixip.contactStages`. */
export declare class ContactStages extends APIResource {
    /** Active stages in board order; `archived: true` adds archived ones at the end. */
    list(params?: {
        archived?: boolean;
    }, options?: RequestOptions): Promise<{
        stages: ContactStageInfo[];
        canManage: boolean;
    }>;
    /**
     * Adds a stage (its key is made from the label), at the end or before another stage.
     * @example await zixip.contactStages.create({ label: 'Proposal sent', before: 'won' });
     */
    create(input: {
        label: string;
        kind?: ContactStageKind;
        before?: ContactStage;
    }, options?: RequestOptions): Promise<{
        key: string;
    }>;
    /** Renames a stage ('' puts a built-in one back to its own name) or changes its kind. */
    update(key: ContactStage, input: {
        label?: string;
        kind?: ContactStageKind;
    }, options?: RequestOptions): Promise<{
        key: string;
        label: string;
        kind: ContactStageKind;
    }>;
    /** Puts every active stage in this order. */
    reorder(keys: ContactStage[], options?: RequestOptions): Promise<{
        keys: string[];
    }>;
    /** Archives a stage; its contacts move to `moveTo` (required when it has any). */
    archive(key: ContactStage, params?: {
        moveTo?: ContactStage;
    }, options?: RequestOptions): Promise<{
        key: string;
        archived: true;
        moved: number;
    }>;
    restore(key: ContactStage, options?: RequestOptions): Promise<{
        key: string;
        archived: false;
    }>;
}

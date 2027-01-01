/** Workspace records live on the authenticated API. Never put a workspace key in a website. */
import { type RequestOptions } from '../http.ts';
import type { PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
export type RecordFieldType = 'text' | 'paragraph' | 'email' | 'url' | 'number' | 'money' | 'date' | 'dateTime' | 'choice' | 'checkbox' | 'relation' | 'photo';
export interface RecordField {
    /** Stable across label edits. Lowercase ASCII letters, digits and underscores. */
    key: string;
    label: string;
    type: RecordFieldType;
    required?: boolean;
    /** Available to assigned teammates. Omitted fields are manager-only. */
    team?: boolean;
    options?: string[];
    /** ISO currency for money. Values are integer minor units. */
    currency?: string;
    min?: number;
    max?: number;
    /** Target published collection for a record relationship. */
    collectionId?: string;
}
export interface RecordView {
    name: string;
    mine?: boolean;
    field?: string;
    equals?: string;
    sort?: 'newest' | 'oldest' | 'title';
}
export interface RecordDefinition {
    name: string;
    titleLabel: string;
    fields: RecordField[];
    views?: RecordView[];
}
export interface RecordCollection {
    id: string;
    /** Advances on every draft save or publication. */
    version: number;
    /** Published schema revision, zero while the first definition is still a draft. */
    revision: number;
    published: RecordDefinition | null;
    draft: RecordDefinition | null;
    updatedAt: string;
}
export interface RecordCollections {
    collections: RecordCollection[];
    canManage: boolean;
    canExport: boolean;
}
export interface RecordImpact {
    existing: number;
    added: string[];
    renamed: string[];
    /** Publishing is refused while any blocking change remains. */
    blocked: string[];
}
export interface RecordDraft {
    collection: RecordCollection;
    impact: RecordImpact;
}
export type RecordValue = string | number | boolean;
export interface BusinessRecord {
    id: string;
    number: number;
    collectionId: string;
    version: number;
    revision: number;
    title: string;
    reference: string | null;
    contact: {
        id: string;
        name: string;
        email: string | null;
    } | null;
    assignee: {
        id: string;
        name: string;
    } | null;
    values: Record<string, RecordValue>;
    relations: Record<string, {
        id: string;
        title: string;
    }>;
    /** Ready private photos keyed by field. Fetch bytes with an authenticated request. */
    photos: Record<string, {
        id: string;
        bytes: number;
    }>;
    archivedAt: string | null;
    createdAt: string;
    updatedAt: string;
}
export interface RecordCreateInput {
    /** Current published collection revision. */
    revision: number;
    title: string;
    /** Unique within this collection, including archived records. */
    reference?: string | null;
    contactId?: string | null;
    assigneeId?: string | null;
    values?: Record<string, RecordValue | null>;
}
export interface RecordUpdateInput extends Partial<RecordCreateInput> {
    /** Current record version and published schema revision prevent stale writes. */
    version: number;
    revision: number;
    archived?: boolean;
}
export interface RecordListParams {
    q?: string;
    archived?: boolean;
    contactId?: string;
    assignee?: string;
    field?: string;
    equals?: string;
    sort?: 'newest' | 'oldest' | 'title';
    cursor?: string;
    limit?: number;
}
export interface RecordImport {
    created: number;
    skipped: number;
    rows: {
        row: number;
        status: 'new' | 'existing' | 'invalid';
        reason?: string;
    }[];
}
/** Assigned work on a private tool. A site has no management, export or sharing routes. */
export declare class MemberRecords extends APIResource {
    collections(options?: RequestOptions): Promise<RecordCollections>;
    list(collectionId: string, params?: RecordListParams, options?: RequestOptions): PagePromise<BusinessRecord>;
    get(id: string, options?: RequestOptions): Promise<BusinessRecord>;
    /** Supply only changed values. Send null to clear an optional field. */
    update(id: string, input: RecordUpdateInput, options?: RequestOptions): Promise<BusinessRecord>;
}
/** Reusable tables, independent of website deployments. Sharing requires the owner in Zixip. */
export declare class Records extends MemberRecords {
    /** People who can be assigned a record, including workers without CRM access. */
    assignees(options?: RequestOptions): Promise<{
        members: import('../types.ts').Person[];
        me: string | null;
    }>;
    template(lang?: 'en' | 'es', options?: RequestOptions): Promise<RecordDefinition>;
    /** Create an unpublished collection or replace the current draft at an expected version. */
    draft(definition: RecordDefinition, current?: {
        id: string;
        version: number;
    }, options?: RequestOptions): Promise<RecordDraft>;
    /** Publishing is an explicit action, separate from saving a draft. */
    publish(collectionId: string, version: number, options?: RequestOptions): Promise<RecordCollection>;
    /** Discard unpublished edits at this version. Published records stay intact. */
    discard(collectionId: string, version: number, options?: RequestOptions): Promise<{
        discarded: boolean;
    }>;
    create(collectionId: string, input: RecordCreateInput, options?: RequestOptions): Promise<BusinessRecord>;
    /** Attach a JPEG, PNG or WebP to a saved record, or pass null to remove it. */
    setPhoto(id: string, key: string, file: Blob | null, at: {
        revision: number;
        version: number;
    }, options?: RequestOptions): Promise<BusinessRecord>;
    photo(id: string, key: string, options?: RequestOptions): Promise<Uint8Array<ArrayBufferLike>>;
    /** Runs a preview by default. Every import row requires a stable reference. */
    importCsv(collectionId: string, input: {
        revision: number;
        csv: string;
        commit?: boolean;
    }, options?: RequestOptions): Promise<RecordImport>;
    /** Dashboard export. Opt in to additional columns by comma-separated stable key. Requires lead:export. */
    exportCsv(collectionId: string, params?: Omit<RecordListParams, 'limit' | 'cursor'> & {
        fields?: string;
    }, options?: RequestOptions): Promise<string>;
}

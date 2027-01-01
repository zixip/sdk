/** Workspace records live on the authenticated API. Never put a workspace key in a website. */
import { type RequestOptions, path } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';

export type RecordFieldType =
  | 'text'
  | 'paragraph'
  | 'email'
  | 'url'
  | 'number'
  | 'money'
  | 'date'
  | 'dateTime'
  | 'choice'
  | 'checkbox'
  | 'relation'
  | 'photo';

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
  contact: { id: string; name: string; email: string | null } | null;
  assignee: { id: string; name: string } | null;
  values: Record<string, RecordValue>;
  relations: Record<string, { id: string; title: string }>;
  /** Ready private photos keyed by field. Fetch bytes with an authenticated request. */
  photos: Record<string, { id: string; bytes: number }>;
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
  rows: { row: number; status: 'new' | 'existing' | 'invalid'; reason?: string }[];
}

/** Assigned work on a private tool. A site has no management, export or sharing routes. */
export class MemberRecords extends APIResource {
  collections(options?: RequestOptions): Promise<RecordCollections> {
    return this.getJson('/record-collections', undefined, options);
  }
  list(
    collectionId: string,
    params: RecordListParams = {},
    options?: RequestOptions,
  ): PagePromise<BusinessRecord> {
    return this.paginate<BusinessRecord, Page<BusinessRecord>>(async (cursor) => {
      const res = await this.getJson<{ records: BusinessRecord[]; nextCursor: string | null }>(
        path`/record-collections/${collectionId}/records`,
        { ...params, cursor: cursor ?? params.cursor },
        options,
      );
      return { data: res.records, nextCursor: res.nextCursor, hasMore: !!res.nextCursor };
    });
  }
  get(id: string, options?: RequestOptions): Promise<BusinessRecord> {
    return this.getJson(path`/records/${id}`, undefined, options);
  }
  /** Supply only changed values. Send null to clear an optional field. */
  update(id: string, input: RecordUpdateInput, options?: RequestOptions): Promise<BusinessRecord> {
    return this.send('PATCH', path`/records/${id}`, { body: input }, options);
  }
}

/** Reusable tables, independent of website deployments. Sharing requires the owner in Zixip. */
export class Records extends MemberRecords {
  /** People who can be assigned a record, including workers without CRM access. */
  assignees(options?: RequestOptions) {
    return this.getJson<{ members: import('../types.ts').Person[]; me: string | null }>(
      '/record-collections/assignees',
      undefined,
      options,
    );
  }
  template(lang: 'en' | 'es' = 'en', options?: RequestOptions): Promise<RecordDefinition> {
    return this.getJson('/record-collections/templates/jobs', { lang }, options);
  }
  /** Create an unpublished collection or replace the current draft at an expected version. */
  draft(
    definition: RecordDefinition,
    current?: { id: string; version: number },
    options?: RequestOptions,
  ): Promise<RecordDraft> {
    return this.send(
      'POST',
      '/record-collections/draft',
      {
        body: {
          definition,
          ...(current && { collectionId: current.id, version: current.version }),
        },
        autoIdempotencyKey: true,
      },
      options,
    );
  }
  /** Publishing is an explicit action, separate from saving a draft. */
  publish(
    collectionId: string,
    version: number,
    options?: RequestOptions,
  ): Promise<RecordCollection> {
    return this.send(
      'POST',
      path`/record-collections/${collectionId}/publish`,
      { body: { version } },
      options,
    );
  }
  /** Discard unpublished edits at this version. Published records stay intact. */
  discard(collectionId: string, version: number, options?: RequestOptions) {
    return this.send<{ discarded: boolean }>(
      'POST',
      path`/record-collections/${collectionId}/discard`,
      { body: { version } },
      options,
    );
  }
  create(
    collectionId: string,
    input: RecordCreateInput,
    options?: RequestOptions,
  ): Promise<BusinessRecord> {
    return this.send(
      'POST',
      path`/record-collections/${collectionId}/records`,
      { body: input, autoIdempotencyKey: true },
      options,
    );
  }
  /** Attach a JPEG, PNG or WebP to a saved record, or pass null to remove it. */
  setPhoto(
    id: string,
    key: string,
    file: Blob | null,
    at: { revision: number; version: number },
    options?: RequestOptions,
  ): Promise<BusinessRecord> {
    return this.send(
      file ? 'PUT' : 'DELETE',
      path`/records/${id}/photos/${key}`,
      {
        query: { revision: at.revision, version: at.version },
        ...(file && { rawBody: file, contentType: 'application/octet-stream' }),
      },
      options,
    );
  }
  photo(id: string, key: string, options?: RequestOptions) {
    return this.send<Uint8Array>(
      'GET',
      path`/records/${id}/photos/${key}`,
      { responseType: 'bytes' },
      options,
    );
  }
  /** Runs a preview by default. Every import row requires a stable reference. */
  importCsv(
    collectionId: string,
    input: { revision: number; csv: string; commit?: boolean },
    options?: RequestOptions,
  ): Promise<RecordImport> {
    return this.send(
      'POST',
      path`/record-collections/${collectionId}/import`,
      { body: input },
      options,
    );
  }
  /** Dashboard export. Opt in to additional columns by comma-separated stable key. Requires lead:export. */
  exportCsv(
    collectionId: string,
    params: Omit<RecordListParams, 'limit' | 'cursor'> & { fields?: string } = {},
    options?: RequestOptions,
  ) {
    return this.send<string>(
      'GET',
      path`/record-collections/${collectionId}/export.csv`,
      { query: { ...params }, responseType: 'text' },
      options,
    );
  }
}

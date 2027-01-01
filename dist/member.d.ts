import { type ForSiteOptions } from './site-options.ts';
import type { RequestOptions } from './http.ts';
import type { BusinessRecord, RecordUpdateInput } from './resources/records.ts';
import { WorkspaceClient } from './workspace-client.ts';
type Allowed<Resource extends keyof WorkspaceClient, Methods extends keyof WorkspaceClient[Resource]> = Pick<WorkspaceClient[Resource], Methods>;
/** Routes a site can request. Check (await client.me()).can for the current member's permissions. */
export type MemberClient = Pick<WorkspaceClient, 'me' | 'orgId' | 'baseUrl' | 'crm' | 'inbox'> & {
    contacts: Allowed<'contacts', 'list' | 'get' | 'tags' | 'stages' | 'update' | 'setStage' | 'notes' | 'activities' | 'delete' | 'followUp'> & {
        emails: Pick<WorkspaceClient['contacts']['emails'], 'send'>;
    };
    contactStages: Allowed<'contactStages', 'list'>;
    records: Allowed<'records', 'collections' | 'list' | 'get'> & {
        update(id: string, input: Required<Pick<RecordUpdateInput, 'version' | 'revision' | 'values'>>, options?: RequestOptions): Promise<BusinessRecord>;
    };
    tasks: Allowed<'tasks', 'list' | 'counts' | 'get' | 'create' | 'update' | 'complete' | 'reopen' | 'delete'>;
    deals: Allowed<'deals', 'list' | 'pipeline' | 'get' | 'create' | 'update' | 'move' | 'win' | 'lose' | 'delete'>;
    links: Allowed<'links', 'list' | 'listPaged' | 'get' | 'create' | 'update' | 'setTarget' | 'setRouting' | 'archive'>;
    pages: Allowed<'pages', 'list' | 'get' | 'setStatus' | 'archive' | 'restore'>;
};
/** Use only in a private site published with workspace access. Needs no key or customer server. */
export declare function forMemberSite(options?: ForSiteOptions): MemberClient;
export {};

import type { ZixipOptions } from './base.ts';
import type { Usage, WhoAmI } from './client.ts';
import { type SiteMember } from './site-member.ts';
import { type HttpClient, type RequestOptions } from './http.ts';
import { Contacts } from './resources/contacts.ts';
import { MemberRecords } from './resources/records.ts';
import { Deals } from './resources/deals.ts';
import { ContactStages } from './resources/contactStages.ts';
import { Inbox } from './resources/inbox.ts';
import { Links } from './resources/links.ts';
import { Pages } from './resources/pages.ts';
import { Crm, Tasks } from './resources/tasks.ts';
import { Leads } from './resources/leads.ts';
export declare function workspaceHttp(options: ZixipOptions): HttpClient;
/** Shared by the full SDK and the private site browser module. Permissions come from the server. */
export declare class WorkspaceClient {
    #private;
    /** CRM contacts, their notes, logged activities and emails. */
    readonly contacts: Contacts;
    /** CRM tasks and follow-ups. */
    readonly tasks: Tasks;
    /** Lead capture from website forms (works with a publishable key). */
    readonly leads: Leads;
    /** CRM deals and the pipeline. */
    readonly deals: Deals;
    /** Versioned private records. A member tool can access only assigned records. */
    readonly records: MemberRecords;
    /** The pipeline's stages: rename, reorder, add and archive. */
    readonly contactStages: ContactStages;
    /** The shared inbox: form messages, email replies and bookings, assigned and done/open. */
    readonly inbox: Inbox;
    /** CRM-wide lookups (teammates who can own work). */
    readonly crm: Crm;
    /** Short links, QR codes, routing and names. */
    readonly links: Links;
    /** Pages, their versions, stats and form responses. */
    readonly pages: Pages;
    constructor(options?: ZixipOptions, http?: HttpClient, RecordResource?: typeof MemberRecords);
    /** The base URL requests go to (no trailing slash). */
    get baseUrl(): string;
    /**
     * The API key in use and its workspace (`GET /key`). Needs an API key.
     * @example const { key, org } = await zixip.whoami(); // key.access: 'read' | 'write'
     */
    whoami(options?: RequestOptions): Promise<WhoAmI>;
    /**
     * The workspace's plan, what it includes and how much of each limit is used (like the MCP's
     * whoami). Any key that can read links can call it.
     * @example
     * const { plan, usage } = await zixip.usage();
     * console.log(plan.name, `${usage.links.used}/${usage.links.limit ?? '∞'} links`);
     */
    usage(options?: RequestOptions): Promise<Usage>;
    /**
     * The signed-in member a private site's code acts as (`Zixip.forSite()` on a site that declares
     * access): name, role, workspace and `can`, what this page may do as them. Use it to greet them
     * and hide what they can't do.
     * @example
     * const me = await zixip.me();
     * if (!me.can.includes('lead:read')) showNoAccess();
     */
    me(options?: RequestOptions): Promise<SiteMember>;
    /** The workspace id requests target: the `orgId` option, or the API key's (looked up once). */
    orgId(options?: RequestOptions): Promise<string>;
}

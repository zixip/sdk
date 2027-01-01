import { HttpClient, type RequestOptions, type RequestSpec } from './http.ts';
/** A route a private site's code may call (the API's `SITE_ROUTES`; a test keeps them equal). */
export interface SiteMemberRoute {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    /** Under the API base: `/orgs/:orgId/contacts`. */
    pattern: string;
    /** The permission the site must declare; null for any member (`me`). */
    permission: string | null;
}
/** What site code may call today: who the member is, and reading and changing the CRM. */
export declare const SITE_MEMBER_ROUTES: readonly SiteMemberRoute[];
/** The signed-in member, as `zixip.me()` returns them. */
export interface SiteMember {
    /** Their display name (null when they never set one). */
    name: string | null;
    /** Their role in the workspace: `owner`, `admin`, `editor`, `viewer`, `sales`, `worker`, … */
    role: string;
    orgId: string;
    /** The workspace's name. */
    workspace: string;
    /**
     * What this page may do as them: their role's permissions within what the site declared and
     * what its deployer and publisher hold. Hide what isn't here instead of showing an error.
     */
    can: string[];
}
/** A `confirmation_required` answer: what to open, and what to poll. */
export interface Pending {
    confirmationId: string;
    confirmUrl: string;
    kind: string;
}
/** The transport for a member client: checks each call against the declared access first. */
export declare class SiteMemberHttpClient extends HttpClient {
    readonly access: ReadonlySet<string>;
    constructor(base: HttpClient, access: readonly string[], version?: string);
    request<T>(spec: RequestSpec, options?: RequestOptions): Promise<T>;
    private precheck;
}

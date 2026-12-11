/**
 * The base of every resource class. A resource gets the client core and builds requests under
 * `/orgs/{orgId}`; the org id is resolved once (from the options, or from the API key via
 * `GET /key`) and shared by all resources of a client.
 *
 * To add a resource: create `src/resources/<name>.ts` exporting a class that extends
 * `APIResource`, register it in `src/client.ts`, and export it from `src/index.ts`.
 */
import type { HttpClient, HttpMethod, Query, RequestOptions, RequestSpec } from './http.ts';
import { type Page, type PageFetcher, PagePromise } from './pagination.ts';
/** What resources need from the client. */
export interface ClientCore {
    readonly http: HttpClient;
    /** The workspace every `/orgs/{orgId}` request targets. */
    orgId(options?: RequestOptions): Promise<string>;
}
export declare abstract class APIResource {
    protected readonly core: ClientCore;
    constructor(core: ClientCore);
    /** A request to `/orgs/{orgId}{spec.path}`. */
    protected orgRequest<T>(spec: RequestSpec, options?: RequestOptions): Promise<T>;
    protected send<T>(method: HttpMethod, path: string, init?: Omit<RequestSpec, 'method' | 'path'>, options?: RequestOptions): Promise<T>;
    protected getJson<T>(path: string, query?: Query, options?: RequestOptions): Promise<T>;
    /** Builds a {@link PagePromise} from a function that fetches the page at a cursor. */
    protected paginate<T, P extends Page<T>>(fetchPage: PageFetcher<P>): PagePromise<T, P>;
}

/**
 * The transport every resource goes through: URL and query building, auth headers, JSON or text
 * bodies, per-attempt timeouts, retries with backoff, and typed errors. Only standard web APIs
 * (fetch, URL, AbortController, setTimeout), so it runs in browsers, Node 20+, Bun, Deno and
 * Cloudflare Workers.
 */
import { type ZixipOptions } from './base.ts';
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** A request body `fetch` sends as is (`BodyInit`, named without the DOM lib). */
export type RawBody = NonNullable<RequestInit['body']>;
/**
 * The view's bytes backed by a plain `ArrayBuffer`, as `fetch` and WebCrypto take them. No copy
 * unless the view sits on a `SharedArrayBuffer`.
 */
export declare function ownBytes(view: ArrayBufferView): Uint8Array<ArrayBuffer>;
/** A `fetch`-compatible function (the global one, undici, a test double, a proxying wrapper). */
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;
/** Per-call options, accepted as the last argument of every method. */
export interface RequestOptions {
    /** Cancels the request (and any retry wait). The promise rejects with the signal's reason. */
    signal?: AbortSignal | undefined;
    /**
     * A UUID that makes a POST/PATCH safe to retry: the API runs it once and answers a repeat of
     * the same request (within the hour) with the first answer. With an API key the SDK makes one
     * for every write, so you only pass your own to repeat a call across processes (a job queue
     * that may run twice). With a session, only `links.create`, `pages.create` and `orgs.create`
     * honour it.
     */
    idempotencyKey?: string | undefined;
    /** Overrides the client's `timeoutMs` for this call (per attempt). */
    timeoutMs?: number | undefined;
    /** Overrides the client's `maxRetries` for this call. */
    maxRetries?: number | undefined;
    /** Extra headers for this call. */
    headers?: Record<string, string> | undefined;
}
export type QueryPrimitive = string | number | boolean | Date;
/** Arrays are sent comma-joined (`links=a,b`), which is how every list parameter is parsed. */
export type QueryValue = QueryPrimitive | readonly QueryPrimitive[] | null | undefined;
export type Query = Record<string, QueryValue>;
export interface RequestSpec {
    method: HttpMethod;
    /** Path below the base URL, starting with `/` (already encoded). */
    path: string;
    query?: Query | undefined;
    /** Sent as JSON. */
    body?: unknown;
    /** Sent as is (file uploads, CSV); takes precedence over `body`. */
    rawBody?: RawBody | undefined;
    /** Content type for `rawBody`. */
    contentType?: string | undefined;
    /** `text` for CSV downloads, `bytes` for files (a ZIP export, a PNG); JSON otherwise. */
    responseType?: 'json' | 'text' | 'bytes' | undefined;
    /**
     * The route honours `Idempotency-Key` for session callers too (its command id), so a key is
     * generated even without an API key.
     */
    autoIdempotencyKey?: boolean | undefined;
}
export interface HttpConfig {
    apiKey: string | undefined;
    baseUrl: string;
    fetch: FetchLike;
    timeoutMs: number;
    maxRetries: number;
    headers: Record<string, string>;
    credentials: RequestInit['credentials'] | undefined;
}
/** `?a=1&b=x,y`, skipping undefined and null; '' when there is nothing to send. */
export declare function buildQuery(query: Query | undefined): string;
/** Encodes path segments: path`/contacts/${id}/notes` → `/contacts/<encoded id>/notes`. */
export declare function path(strings: TemplateStringsArray, ...values: (string | number)[]): string;
export declare class HttpClient {
    readonly config: HttpConfig;
    constructor(config: HttpConfig);
    /** Sends one API request, retrying where it's safe, and returns the parsed body. */
    request<T>(spec: RequestSpec, options?: RequestOptions): Promise<T>;
    private headersFor;
    private attempt;
}
/** The transport for these options (shared by the client and the forms module). */
export declare function httpClientFor(options: ZixipOptions): HttpClient;

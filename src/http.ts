/**
 * The transport every resource goes through: URL and query building, auth headers, JSON or text
 * bodies, per-attempt timeouts, retries with backoff, and typed errors. Only standard web APIs
 * (fetch, URL, AbortController, setTimeout), so it runs in browsers, Node 20+, Bun, Deno and
 * Cloudflare Workers.
 */
import { VERSION, type ZixipOptions, baseUrlOf } from './base.ts';
import {
  ApiConnectionError,
  TimeoutError,
  ZixipError,
  errorFromResponse,
  parseRetryAfter,
} from './errors.ts';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** A request body `fetch` sends as is (`BodyInit`, named without the DOM lib). */
export type RawBody = NonNullable<RequestInit['body']>;

/**
 * The view's bytes backed by a plain `ArrayBuffer`, as `fetch` and WebCrypto take them. No copy
 * unless the view sits on a `SharedArrayBuffer`.
 */
export function ownBytes(view: ArrayBufferView): Uint8Array<ArrayBuffer> {
  if (view.buffer instanceof ArrayBuffer) {
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  }
  const copy = new Uint8Array(view.byteLength);
  copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
  return copy;
}

const isList = (value: QueryValue): value is readonly QueryPrimitive[] => Array.isArray(value);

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

/** A `retry-after` longer than this isn't worth blocking on: the error is thrown instead. */
const MAX_RETRY_AFTER_MS = 60_000;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8_000;

function serializeValue(value: QueryPrimitive): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

/** `?a=1&b=x,y`, skipping undefined and null; '' when there is nothing to send. */
export function buildQuery(query: Query | undefined): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    if (isList(value)) {
      if (value.length === 0) continue;
      params.set(key, value.map(serializeValue).join(','));
    } else {
      params.set(key, serializeValue(value));
    }
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** Encodes path segments: path`/contacts/${id}/notes` → `/contacts/<encoded id>/notes`. */
export function path(strings: TemplateStringsArray, ...values: (string | number)[]): string {
  let out = strings[0] ?? '';
  values.forEach((value, i) => {
    out += encodeURIComponent(String(value)) + (strings[i + 1] ?? '');
  });
  return out;
}

/** A random UUID v4, from WebCrypto when available (secure contexts), else Math.random. */
function uuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('The operation was aborted', 'AbortError');
}

function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortReason(signal));
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal!));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Exponential backoff with jitter: 0.5s, 1s, 2s, ... up to 8s, each between 50% and 100%. */
function backoffMs(retry: number): number {
  const base = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** retry);
  return Math.round(base * (0.5 + Math.random() * 0.5));
}

function parseBody(text: string): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

type Attempt =
  | { kind: 'ok'; value: unknown }
  | { kind: 'error'; error: ZixipError; retryable: boolean; retryAfterMs: number | undefined };

export class HttpClient {
  constructor(readonly config: HttpConfig) {}

  /** Sends one API request, retrying where it's safe, and returns the parsed body. */
  async request<T>(spec: RequestSpec, options: RequestOptions = {}): Promise<T> {
    // With an API key the API remembers every write by its key; with a session only some routes
    // do, and a key sent elsewhere would be ignored (so it mustn't make the request retryable).
    const honoured =
      (spec.method === 'POST' || spec.method === 'PATCH') &&
      (spec.autoIdempotencyKey || this.config.apiKey !== undefined);
    const idempotencyKey = honoured ? (options.idempotencyKey ?? uuid()) : undefined;
    const url = `${this.config.baseUrl}${spec.path}${buildQuery(spec.query)}`;
    const headers = this.headersFor(spec, options, idempotencyKey);
    const body = spec.rawBody ?? (spec.body === undefined ? undefined : JSON.stringify(spec.body));
    const maxRetries = Math.max(0, options.maxRetries ?? this.config.maxRetries);
    // 429 is refused before anything runs, so it's always safe to send again, and so is a 409
    // `request_in_progress` (the first try with this key is still running: the repeat waits for
    // its answer). Other failures may have happened after the change was made: only GET/PUT/DELETE,
    // or a write the API keeps by its idempotency key, are sent twice.
    const replayable =
      ['GET', 'PUT', 'DELETE'].includes(spec.method) || idempotencyKey !== undefined;

    for (let retry = 0; ; retry++) {
      const attempt = await this.attempt(url, spec, headers, body, options);
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- T is the endpoint's documented response, chosen by the resource method
      if (attempt.kind === 'ok') return attempt.value as T;
      const { error } = attempt;
      const canRetry =
        retry < maxRetries &&
        (error.status === 429 ||
          (error.code === 'request_in_progress' && idempotencyKey !== undefined) ||
          (attempt.retryable && replayable)) &&
        (attempt.retryAfterMs === undefined || attempt.retryAfterMs <= MAX_RETRY_AFTER_MS);
      if (!canRetry) throw error;
      await sleep(attempt.retryAfterMs ?? backoffMs(retry), options.signal);
    }
  }

  private headersFor(
    spec: RequestSpec,
    options: RequestOptions,
    idempotencyKey: string | undefined,
  ): Record<string, string> {
    const headers: Record<string, string> = {
      accept:
        spec.responseType === 'text'
          ? 'text/csv, text/plain, application/json'
          : spec.responseType === 'bytes'
            ? '*/*'
            : 'application/json',
      ...this.config.headers,
    };
    if (this.config.apiKey) headers.authorization = `Bearer ${this.config.apiKey}`;
    if (spec.rawBody !== undefined) {
      if (spec.contentType) headers['content-type'] = spec.contentType;
    } else if (spec.body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    if (idempotencyKey !== undefined) headers['idempotency-key'] = idempotencyKey;
    return { ...headers, ...options.headers };
  }

  private async attempt(
    url: string,
    spec: RequestSpec,
    headers: Record<string, string>,
    body: RawBody | undefined,
    options: RequestOptions,
  ): Promise<Attempt> {
    const userSignal = options.signal;
    if (userSignal?.aborted) throw abortReason(userSignal);
    const controller = new AbortController();
    let timedOut = false;
    const timeoutMs = options.timeoutMs ?? this.config.timeoutMs;
    const timer =
      timeoutMs > 0 && Number.isFinite(timeoutMs)
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : undefined;
    const onAbort = () => controller.abort(abortReason(userSignal!));
    userSignal?.addEventListener('abort', onAbort, { once: true });

    // An API redirect must never replay credentials or a request body to another service.
    const init: RequestInit = {
      method: spec.method,
      headers,
      signal: controller.signal,
      redirect: 'manual',
    };
    if (body !== undefined) init.body = body;
    // Cloudflare Workers reject `credentials`, so it's only set when asked for.
    if (this.config.credentials) init.credentials = this.config.credentials;

    try {
      const response = await this.config.fetch(url, init);
      if (response.ok && spec.responseType === 'bytes') {
        return { kind: 'ok', value: new Uint8Array(await response.arrayBuffer()) };
      }
      // Response.text() removes the UTF-8 marker that spreadsheets need in CSV files.
      if (response.ok && spec.responseType === 'text') {
        const decoder = new TextDecoder(undefined, { ignoreBOM: true });
        return { kind: 'ok', value: decoder.decode(await response.arrayBuffer()) };
      }
      const value = parseBody(await response.text());
      if (response.ok) return { kind: 'ok', value };
      const error = errorFromResponse(response.status, value, response.headers);
      const retryAfter = parseRetryAfter(response.headers.get('retry-after'));
      return {
        kind: 'error',
        error,
        retryable: [502, 503, 504].includes(response.status),
        retryAfterMs: retryAfter === undefined ? undefined : retryAfter * 1000,
      };
    } catch (cause) {
      if (userSignal?.aborted) throw abortReason(userSignal);
      const error = timedOut
        ? new TimeoutError({ message: `Request timed out after ${timeoutMs} ms`, cause })
        : new ApiConnectionError({
            message: `Could not reach the Zixip API: ${cause instanceof Error ? cause.message : String(cause)}`,
            cause,
          });
      return { kind: 'error', error, retryable: true, retryAfterMs: undefined };
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      userSignal?.removeEventListener('abort', onAbort);
    }
  }
}

/** The transport for these options (shared by the client and the forms module). */
export function httpClientFor(options: ZixipOptions): HttpClient {
  // Outside browsers the SDK names itself; in a browser the header would need a CORS allowance.
  const sdk: Record<string, string> =
    (globalThis as { document?: unknown }).document === undefined
      ? { 'x-zixip-sdk': `js/${VERSION}` }
      : {};
  return new HttpClient({
    apiKey: options.apiKey,
    baseUrl: baseUrlOf(options),
    fetch: options.fetch ?? ((input, init) => globalThis.fetch(input, init)),
    timeoutMs: options.timeoutMs ?? 30_000,
    maxRetries: options.maxRetries ?? 2,
    headers: { ...sdk, ...options.headers },
    credentials: options.credentials,
  });
}

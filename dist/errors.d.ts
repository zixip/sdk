/**
 * Every error the SDK throws extends {@link ZixipError}, so one `instanceof` check catches them
 * all. Branch on the subclass or on `code` (the API's machine-readable `error` field), never on
 * `message`, which is written for people and may change.
 */
/** The JSON body of an API error: `{ error, message?, details? }`. */
export interface ErrorBody {
    /** Machine-readable code, e.g. `invalid_input`, `not_found`, `entitlement_required`. */
    error: string;
    /** A human-readable explanation, when the API gives one. */
    message?: string;
    /** Extra context: validation issues, which limit was hit, which field conflicts. */
    details?: unknown;
}
/** Codes the API sends today. Other strings may appear; treat unknown ones as generic failures. */
export type ErrorCode = 'invalid_input' | 'unauthenticated' | 'invalid_api_key' | 'forbidden' | 'forbidden_origin' | 'entitlement_required' | 'limit_reached' | 'not_found' | 'conflict' | 'duplicate_command' | 'request_in_progress' | 'rate_limited' | 'too_large' | 'unsupported_type' | 'billing_unavailable' | 'unknown_host' | 'internal' | 'connection_error' | 'timeout' | 'webhook_verification_failed' | (string & {});
export interface ZixipErrorInit {
    status?: number | undefined;
    code: ErrorCode;
    message?: string | undefined;
    details?: unknown;
    requestId?: string | undefined;
    headers?: Headers | undefined;
    cause?: unknown;
}
/** Base class of every SDK error. */
export declare class ZixipError extends Error {
    name: string;
    /** HTTP status; undefined when no response arrived (network failure, timeout). */
    readonly status: number | undefined;
    /** The API's `error` code, or an SDK code (`connection_error`, `timeout`, ...). */
    readonly code: ErrorCode;
    /** The API's `details`, e.g. validation issues or `{ entitlement: 'api.enabled' }`. */
    readonly details: unknown;
    /** The `x-request-id` response header: quote it when reporting a problem. */
    readonly requestId: string | undefined;
    /** The response headers, when there was a response. */
    readonly headers: Headers | undefined;
    constructor(init: ZixipErrorInit);
    /**
     * `details.reason`, when the API gives one: why it refused, e.g. `mail_not_configured`, or
     * `bounce` / `complaint` for an email address we no longer send to.
     */
    get reason(): string | undefined;
    /** `details.field`, when the error is about one input, e.g. `email`, `to`, `from`, `slug`. */
    get field(): string | undefined;
    /** One key of `details` (e.g. `missing`, `problems`), when the API sent an object. */
    detail(key: string): unknown;
}
/** 401: no credentials, or the API key is unknown, revoked, expired or for the other brand. */
export declare class AuthenticationError extends ZixipError {
    name: string;
}
/** 403: the key or member lacks the permission (`forbidden`), or the Origin isn't trusted. */
export declare class PermissionError extends ZixipError {
    name: string;
}
/**
 * 403 `entitlement_required`: the workspace's plan doesn't include the feature. `details` names
 * it, e.g. `{ entitlement: 'api.enabled' }` or `{ entitlement: 'routing.rules', value: 'ab' }`.
 */
export declare class EntitlementError extends PermissionError {
    name: string;
    /** The entitlement the plan is missing, e.g. `api.enabled`, `leads.enabled`. */
    get entitlement(): string | undefined;
}
/** 404: no such resource in this workspace (or it isn't yours: both look the same). */
export declare class NotFoundError extends ZixipError {
    name: string;
}
/**
 * 400 / 422 `invalid_input`, 413 `too_large`, 415 unsupported file: the request itself is wrong.
 * For `invalid_input`, `details` usually holds the validation issues or `{ field }`.
 */
export declare class ValidationError extends ZixipError {
    name: string;
}
/** 409: the change conflicts with current state (`conflict`, `duplicate_command`). */
export declare class ConflictError extends ZixipError {
    name: string;
}
/**
 * 409 `limit_reached`: a limit (`details.limit`, `details.max`) is used up. Most are the plan's
 * (`links.max`, `mail.monthly_max`). New workspaces also have daily limits for their first two
 * weeks and until they're on a paid plan (`newAccount` is true): `newAccount.links` (links created
 * a day), `newAccount.captures` (form answers and captures a day), `api.daily_writes` (changes
 * through API keys a day) and `mail.newOrg` (emails a day). Those start again within 24 hours.
 */
export declare class LimitReachedError extends ConflictError {
    name: string;
    /** Which limit: `details.limit`, e.g. `links.max` or `newAccount.links`. */
    get limit(): string | undefined;
    /** The most allowed (`details.max`), when the API says. */
    get max(): number | undefined;
    /** A new workspace's daily limit (not the plan's): it lifts as the workspace ages and pays. */
    get newAccount(): boolean;
}
/**
 * 429: too many requests. The SDK already retried; `retryAfter` says how long to wait. `code` is
 * `rate_limited`, or `quota_exceeded` for a private site's monthly member API calls
 * (`sites.api_calls_monthly`): `scope` is `'member'` when it is this member's share (half the
 * workspace's, once others use private sites that month), else the workspace's.
 */
export declare class RateLimitError extends ZixipError {
    name: string;
    /** Seconds to wait before trying again (from the `retry-after` header), if known. */
    readonly retryAfter: number | undefined;
    constructor(init: ZixipErrorInit & {
        retryAfter?: number | undefined;
    });
    /** The month's member API calls are used up (`quota_exceeded`), not a per-minute limit. */
    get quotaExceeded(): boolean;
    /** Whose quota: `'member'` (this member's share) or `'workspace'`; undefined for rate limits. */
    get scope(): 'member' | 'workspace' | undefined;
}
/** 5xx: something failed on Zixip's side. Safe requests were already retried. */
export declare class ServerError extends ZixipError {
    name: string;
}
/** No response: DNS, TLS, connection reset, offline, CORS refusal. */
export declare class ApiConnectionError extends ZixipError {
    name: string;
    constructor(init?: Partial<ZixipErrorInit>);
}
/** The request took longer than `timeoutMs`. */
export declare class TimeoutError extends ApiConnectionError {
    name: string;
    constructor(init?: Partial<ZixipErrorInit>);
}
/** {@link verifyWebhook} refused the delivery: bad signature, stale timestamp or missing header. */
export declare class WebhookVerificationError extends ZixipError {
    name: string;
    constructor(message: string);
}
/** Seconds from a `retry-after` header (delta seconds or an HTTP date); undefined if absent. */
export declare function parseRetryAfter(value: string | null, now?: number): number | undefined;
/** The typed error for a failed response. `body` is the parsed JSON (or text) it carried. */
export declare function errorFromResponse(status: number, body: unknown, headers: Headers): ZixipError;

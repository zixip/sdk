/**
 * Every error the SDK throws extends {@link ZixipError}, so one `instanceof` check catches them
 * all. Branch on the subclass or on `code` (the API's machine-readable `error` field), never on
 * `message`, which is written for people and may change.
 */
/** Base class of every SDK error. */
export class ZixipError extends Error {
    // Literal names (not `constructor.name`) so they survive minification.
    name = 'ZixipError';
    /** HTTP status; undefined when no response arrived (network failure, timeout). */
    status;
    /** The API's `error` code, or an SDK code (`connection_error`, `timeout`, ...). */
    code;
    /** The API's `details`, e.g. validation issues or `{ entitlement: 'api.enabled' }`. */
    details;
    /** The `x-request-id` response header: quote it when reporting a problem. */
    requestId;
    /** The response headers, when there was a response. */
    headers;
    constructor(init) {
        super(init.message ?? (init.status ? `${init.code} (HTTP ${init.status})` : init.code), init.cause === undefined ? undefined : { cause: init.cause });
        this.status = init.status;
        this.code = init.code;
        this.details = init.details;
        this.requestId = init.requestId;
        this.headers = init.headers;
    }
    /**
     * `details.reason`, when the API gives one: why it refused, e.g. `mail_not_configured`, or
     * `bounce` / `complaint` for an email address we no longer send to.
     */
    get reason() {
        return text(this.detail('reason'));
    }
    /** `details.field`, when the error is about one input, e.g. `email`, `to`, `from`, `slug`. */
    get field() {
        return text(this.detail('field'));
    }
    /** One key of `details` (e.g. `missing`, `problems`), when the API sent an object. */
    detail(key) {
        const details = this.details;
        return typeof details === 'object' && details !== null ? Reflect.get(details, key) : undefined;
    }
}
function text(value) {
    return typeof value === 'string' ? value : undefined;
}
/** 401: no credentials, or the API key is unknown, revoked, expired or for the other brand. */
export class AuthenticationError extends ZixipError {
    name = 'AuthenticationError';
}
/** 403: the key or member lacks the permission (`forbidden`), or the Origin isn't trusted. */
export class PermissionError extends ZixipError {
    name = 'PermissionError';
}
/**
 * 403 `entitlement_required`: the workspace's plan doesn't include the feature. `details` names
 * it, e.g. `{ entitlement: 'api.enabled' }` or `{ entitlement: 'routing.rules', value: 'ab' }`.
 */
export class EntitlementError extends PermissionError {
    name = 'EntitlementError';
    /** The entitlement the plan is missing, e.g. `api.enabled`, `leads.enabled`. */
    get entitlement() {
        return text(this.detail('entitlement'));
    }
}
/** 404: no such resource in this workspace (or it isn't yours: both look the same). */
export class NotFoundError extends ZixipError {
    name = 'NotFoundError';
}
/**
 * 400 / 422 `invalid_input`, 413 `too_large`, 415 unsupported file: the request itself is wrong.
 * For `invalid_input`, `details` usually holds the validation issues or `{ field }`.
 */
export class ValidationError extends ZixipError {
    name = 'ValidationError';
}
/** 409: the change conflicts with current state (`conflict`, `duplicate_command`). */
export class ConflictError extends ZixipError {
    name = 'ConflictError';
}
/**
 * 409 `limit_reached`: a limit (`details.limit`, `details.max`) is used up. Most are the plan's
 * (`links.max`, `mail.monthly_max`). New workspaces also have daily limits for their first two
 * weeks and until they're on a paid plan (`newAccount` is true): `newAccount.links` (links created
 * a day), `newAccount.captures` (form answers and captures a day), `api.daily_writes` (changes
 * through API keys a day) and `mail.newOrg` (emails a day). Those start again within 24 hours.
 */
export class LimitReachedError extends ConflictError {
    name = 'LimitReachedError';
    /** Which limit: `details.limit`, e.g. `links.max` or `newAccount.links`. */
    get limit() {
        return text(this.detail('limit'));
    }
    /** The most allowed (`details.max`), when the API says. */
    get max() {
        const value = this.detail('max');
        return typeof value === 'number' ? value : undefined;
    }
    /** A new workspace's daily limit (not the plan's): it lifts as the workspace ages and pays. */
    get newAccount() {
        return this.reason === 'new_account';
    }
}
/** 429: too many requests. The SDK already retried; `retryAfter` says how long to wait. */
export class RateLimitError extends ZixipError {
    name = 'RateLimitError';
    /** Seconds to wait before trying again (from the `retry-after` header), if known. */
    retryAfter;
    constructor(init) {
        super(init);
        this.retryAfter = init.retryAfter;
    }
}
/** 5xx: something failed on Zixip's side. Safe requests were already retried. */
export class ServerError extends ZixipError {
    name = 'ServerError';
}
/** No response: DNS, TLS, connection reset, offline, CORS refusal. */
export class ApiConnectionError extends ZixipError {
    name = 'ApiConnectionError';
    constructor(init = {}) {
        super({ code: 'connection_error', message: 'Could not reach the Zixip API', ...init });
    }
}
/** The request took longer than `timeoutMs`. */
export class TimeoutError extends ApiConnectionError {
    name = 'TimeoutError';
    constructor(init = {}) {
        super({ code: 'timeout', message: 'The Zixip API request timed out', ...init });
    }
}
/** {@link verifyWebhook} refused the delivery: bad signature, stale timestamp or missing header. */
export class WebhookVerificationError extends ZixipError {
    name = 'WebhookVerificationError';
    constructor(message) {
        super({ code: 'webhook_verification_failed', message });
    }
}
/** Seconds from a `retry-after` header (delta seconds or an HTTP date); undefined if absent. */
export function parseRetryAfter(value, now = Date.now()) {
    if (!value)
        return undefined;
    const seconds = Number(value);
    if (Number.isFinite(seconds))
        return Math.max(0, seconds);
    const at = Date.parse(value);
    return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - now) / 1000));
}
function isErrorBody(value) {
    return (typeof value === 'object' &&
        value !== null &&
        'error' in value &&
        typeof value.error === 'string');
}
/** The typed error for a failed response. `body` is the parsed JSON (or text) it carried. */
export function errorFromResponse(status, body, headers) {
    const parsed = isErrorBody(body) ? body : null;
    const code = parsed?.error ?? (status >= 500 ? 'internal' : `http_${status}`);
    const init = {
        status,
        code,
        message: parsed?.message ?? (typeof body === 'string' && body ? body.slice(0, 500) : undefined),
        details: parsed?.details,
        requestId: headers.get('x-request-id') ?? undefined,
        headers,
    };
    if (code === 'entitlement_required')
        return new EntitlementError(init);
    if (code === 'limit_reached')
        return new LimitReachedError(init);
    switch (status) {
        case 400:
        case 413:
        case 415:
        case 422:
            return new ValidationError(init);
        case 401:
            return new AuthenticationError(init);
        case 403:
            return new PermissionError(init);
        case 404:
            return new NotFoundError(init);
        case 409:
            return new ConflictError(init);
        case 429:
            return new RateLimitError({
                ...init,
                retryAfter: parseRetryAfter(headers.get('retry-after')),
            });
    }
    return status >= 500 ? new ServerError(init) : new ZixipError(init);
}
//# sourceMappingURL=errors.js.map
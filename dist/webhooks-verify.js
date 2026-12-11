/**
 * Webhook signature verification (Standard Webhooks, standardwebhooks.com), with WebCrypto only,
 * so it runs in Node 20+, Bun, Deno, Cloudflare Workers and browsers.
 *
 * Every delivery carries `webhook-id`, `webhook-timestamp` (seconds) and `webhook-signature`
 * (`v1,<base64 HMAC-SHA256>` entries separated by spaces). The HMAC key is the base64 after
 * `whsec_` in the endpoint's secret; the signed content is `{id}.{timestamp}.{raw body}`.
 */
import { WebhookVerificationError } from './errors.js';
/** What `verifyWebhook` throws on a bad signature or timestamp (also in `@zixip/sdk/errors`). */
export { WebhookVerificationError };
const hasGet = (headers) => typeof headers.get === 'function';
function header(headers, name) {
    if (hasGet(headers))
        return headers.get(name) ?? undefined;
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
    const value = key === undefined ? undefined : headers[key];
    return Array.isArray(value) ? value.join(' ') : value;
}
function base64ToBytes(value) {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++)
        bytes[i] = binary.charCodeAt(i);
    return bytes;
}
/** Constant time for equal lengths (the length of an HMAC isn't a secret). */
function timingSafeEqual(a, b) {
    if (a.length !== b.length)
        return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++)
        diff |= a[i] ^ b[i];
    return diff === 0;
}
const encoder = new TextEncoder();
const decoder = new TextDecoder();
/**
 * Checks a webhook delivery's signature and timestamp and returns its parsed event. Throws
 * {@link WebhookVerificationError} when anything is off: don't process the request then.
 *
 * @example
 * // Hono / Cloudflare Workers / Bun / Deno
 * app.post('/hooks/zixip', async (c) => {
 *   const event = await verifyWebhook({
 *     payload: await c.req.text(),
 *     headers: c.req.raw.headers,
 *     secret: c.env.ZIXIP_WEBHOOK_SECRET,
 *   });
 *   if (event.type === 'lead.created') console.log(event.data.fields);
 *   return c.body(null, 204);
 * });
 */
export async function verifyWebhook(options) {
    const { secret, toleranceSeconds = 300 } = options;
    const id = header(options.headers, 'webhook-id');
    const timestamp = header(options.headers, 'webhook-timestamp');
    const signatures = header(options.headers, 'webhook-signature');
    if (!id || !timestamp || !signatures) {
        throw new WebhookVerificationError('Missing webhook-id, webhook-timestamp or webhook-signature');
    }
    if (!/^\d{1,15}$/.test(timestamp))
        throw new WebhookVerificationError('Invalid webhook-timestamp');
    const now = Math.floor((options.now ?? new Date()).getTime() / 1000);
    if (Math.abs(now - Number(timestamp)) > toleranceSeconds) {
        throw new WebhookVerificationError('Webhook timestamp is outside the tolerance');
    }
    const subtle = (options.crypto ?? globalThis.crypto)?.subtle;
    if (!subtle)
        throw new WebhookVerificationError('WebCrypto is not available: pass `crypto`');
    let keyBytes;
    try {
        keyBytes = base64ToBytes(secret.startsWith('whsec_') ? secret.slice(6) : secret);
    }
    catch {
        throw new WebhookVerificationError('The secret is not a valid whsec_ secret');
    }
    if (keyBytes.length === 0)
        throw new WebhookVerificationError('The secret is empty');
    const body = typeof options.payload === 'string'
        ? options.payload
        : decoder.decode(options.payload instanceof ArrayBuffer
            ? new Uint8Array(options.payload)
            : options.payload);
    const key = await subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, [
        'sign',
    ]);
    const expected = new Uint8Array(await subtle.sign('HMAC', key, encoder.encode(`${id}.${timestamp}.${body}`)));
    let valid = false;
    for (const entry of signatures.split(' ')) {
        const comma = entry.indexOf(',');
        if (comma < 0 || entry.slice(0, comma) !== 'v1')
            continue;
        let given;
        try {
            given = base64ToBytes(entry.slice(comma + 1));
        }
        catch {
            continue;
        }
        // Keep checking after a match so timing doesn't reveal which entry matched.
        if (timingSafeEqual(given, expected))
            valid = true;
    }
    if (!valid)
        throw new WebhookVerificationError('No matching webhook signature');
    try {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the signature over this body was verified above
        return JSON.parse(body);
    }
    catch {
        throw new WebhookVerificationError('The webhook payload is not JSON');
    }
}
//# sourceMappingURL=webhooks-verify.js.map
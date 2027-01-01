/**
 * Webhook signature verification (Standard Webhooks, standardwebhooks.com), with WebCrypto only,
 * so it runs in Node 20+, Bun, Deno, Cloudflare Workers and browsers.
 *
 * Every delivery carries `webhook-id`, `webhook-timestamp` (seconds) and `webhook-signature`
 * (`v1,<base64 HMAC-SHA256>` entries separated by spaces). The HMAC key is the base64 after
 * `whsec_` in the endpoint's secret; the signed content is `{id}.{timestamp}.{raw body}`.
 */
import { WebhookVerificationError } from './errors.ts';

/** What `verifyWebhook` throws on a bad signature or timestamp (also in `@zixip/sdk/errors`). */
export { WebhookVerificationError };
import type { IsoDate, IsoDateTime } from './types.ts';

export type WebhookEventType =
  | 'lead.created'
  | 'contact.created'
  | 'task.created'
  | 'task.completed'
  | 'deal.created'
  | 'deal.stage_changed'
  | 'order.created'
  | 'order.paid'
  | 'order.refunded'
  | 'booking.created'
  | 'booking.rescheduled'
  | 'booking.cancelled'
  | 'broadcast.sent'
  | 'contact.unsubscribed'
  | 'webhook.test';

/** A contact as webhooks send it (snake_case, like every webhook payload). */
export interface WebhookContact {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string;
  /** The profile ('' when unknown; birthday null): ContactProfile in snake_case. */
  job_title: string;
  website: string;
  address_line: string;
  city: string;
  region: string;
  postal_code: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  /** YYYY-MM-DD. */
  birthday: string | null;
  language: string;
  socials: Record<string, string>;
  about: string;
  custom: Record<string, string>;
  tags: string[];
  source: string;
  stage: string;
  created_at: IsoDateTime;
}

export interface LeadCreatedData {
  id: string;
  created_at: IsoDateTime;
  /** A form answer, or a contact card exchange. */
  kind: 'form' | 'exchange';
  form: { id: string; title: string };
  page: { id: string; title: string; url: string };
  /** Answers by field id (handy for Zapier and Make mappings). */
  answers: Record<string, string>;
  /** The same answers with labels, in form order. */
  fields: { id: string; label: string; kind: string; value: string }[];
  /**
   * Files and signatures sent with it (file and signature questions). `url` downloads the file
   * for an hour (`url_expires_at`); later, `zixip.formFiles.link(id)` gives a fresh one.
   */
  files: WebhookFormFile[];
  contact: WebhookContact | null;
}

export interface WebhookFormFile {
  id: string;
  kind: 'file' | 'signature';
  /** The question's field id (also a key of `answers`). */
  field: string;
  name: string;
  content_type: string;
  size: number;
  sha256: string;
  /** `pdf_script`: the PDF has scripts; open it with care. */
  flags: string[];
  url: string | null;
  url_expires_at: IsoDateTime | null;
  signature: {
    method: 'drawn' | 'typed';
    name: string;
    signed_at: IsoDateTime;
    ip_hash: string;
    agreement: string;
    agreement_sha256: string;
  } | null;
}

export interface TaskEventData {
  id: string;
  kind: 'follow_up' | 'call' | 'email' | 'meeting' | 'todo';
  title: string;
  notes: string;
  priority: 'low' | 'normal' | 'high';
  status: 'open' | 'done';
  due_at: IsoDateTime | null;
  all_day: boolean;
  assignee: { id: string; email: string | null } | null;
  completed_at: IsoDateTime | null;
  created_at: IsoDateTime;
  deal_id: string | null;
  contact: WebhookContact | null;
}

/** A shop order (Zixip never takes the payment: the buyer sent it by `channel`). */
export interface OrderEventData {
  id: string;
  /** #1, #2… per workspace. */
  number: number;
  status: 'new' | 'confirmed' | 'paid' | 'cancelled';
  /** `online`: paid on your own Stripe account. */
  channel: 'whatsapp' | 'sms' | 'link' | 'email' | 'online';
  /** Where its money stands (`none` for orders handed over). */
  payment: 'none' | 'pending' | 'paid' | 'partially_refunded' | 'refunded' | 'expired' | 'failed';
  currency: string;
  /** Major units of `currency`: what the buyer pays (items − discount + delivery). */
  total: number;
  subtotal: number;
  discount: number;
  delivery: number;
  /** Refunded so far (online). */
  refunded: number;
  /** The coupon code used. */
  coupon: string | null;
  fulfilment: 'none' | 'delivery' | 'pickup';
  items: {
    product_id: string;
    variant_id: string | null;
    /** The variant's name (`M / Red`). */
    variant: string | null;
    sku: string | null;
    name: string;
    quantity: number;
    /** Major units; null without a fixed price. */
    unit_price: number | null;
  }[];
  customer: { name: string; phone: string | null; email: string | null; address: string };
  note: string;
  page: { id: string; title: string | null; url: string } | null;
  /** A hosted site's cart took it. */
  site_id: string | null;
  created_at: IsoDateTime;
  contact: WebhookContact | null;
}

export interface DealEventData {
  id: string;
  title: string;
  /** Major units of `currency`. */
  value: number;
  currency: string;
  stage: 'lead' | 'qualified' | 'proposal' | 'negotiation' | 'won' | 'lost';
  /** The deal's own probability; null uses the stage's default. */
  probability: number | null;
  expected_close_on: IsoDate | null;
  lost_reason: string;
  closed_at: IsoDateTime | null;
  created_at: IsoDateTime;
  owner: { id: string; email: string | null } | null;
  contact: WebhookContact | null;
}

/** An appointment as webhooks send it (ADR-0021), as it is when the delivery is queued. */
export interface BookingEventData {
  id: string;
  number: number;
  status: 'pending' | 'confirmed' | 'cancelled' | 'no_show';
  service: { id: string; name: string; duration_minutes: number };
  /** Major units of `currency`; null without a price shown. */
  price: number | null;
  currency: string | null;
  staff: { id: string; name: string };
  starts_at: IsoDateTime;
  ends_at: IsoDateTime;
  time_zone: string;
  customer: { name: string; email: string | null; phone: string | null; note: string };
  source: 'page' | 'site' | 'dashboard' | 'api';
  page: { id: string; title: string | null; url: string } | null;
  cancelled_by: 'customer' | 'team' | null;
  cancel_reason: string;
  /** The team marked it as fake: don't write to the customer, the address may be a stranger's. */
  fake: boolean;
  created_at: IsoDateTime;
  contact: WebhookContact | null;
}

/** A newsletter that finished sending (or was stopped early, `stop_reason`). No recipients. */
export interface BroadcastSentData {
  id: string;
  subject: string;
  status: 'sent' | 'stopped';
  audience: { tags: string[]; stages: string[]; sources: string[] };
  recipients: number;
  delivered: number;
  bounced: number;
  failed: number;
  /** `limit`, `ramp`, `paused`, `team`… when it ended early; null when everyone got it. */
  stop_reason: string | null;
  started_at: IsoDateTime | null;
  finished_at: IsoDateTime | null;
}

interface EventOf<T extends WebhookEventType, D> {
  type: T;
  /** When the delivery was queued (ISO). */
  timestamp: IsoDateTime;
  data: D;
}

export type LeadCreatedEvent = EventOf<'lead.created', LeadCreatedData>;
export type ContactCreatedEvent = EventOf<'contact.created', WebhookContact>;
export type TaskCreatedEvent = EventOf<'task.created', TaskEventData>;
export type TaskCompletedEvent = EventOf<'task.completed', TaskEventData>;
export type DealCreatedEvent = EventOf<'deal.created', DealEventData>;
export type DealStageChangedEvent = EventOf<'deal.stage_changed', DealEventData>;
export type OrderCreatedEvent = EventOf<'order.created', OrderEventData>;
/** An online order's payment landed (on your Stripe account). */
export type OrderPaidEvent = EventOf<'order.paid', OrderEventData>;
/** An online order was refunded, in full (`payment: refunded`) or in part. */
export type OrderRefundedEvent = EventOf<'order.refunded', OrderEventData>;
export type BookingCreatedEvent = EventOf<'booking.created', BookingEventData>;
export type BookingRescheduledEvent = EventOf<'booking.rescheduled', BookingEventData>;
export type BookingCancelledEvent = EventOf<'booking.cancelled', BookingEventData>;
export type BroadcastSentEvent = EventOf<'broadcast.sent', BroadcastSentData>;
/** A contact stopped newsletters: their own unsubscribe link, a spam complaint, or the team. */
export type ContactUnsubscribedEvent = EventOf<'contact.unsubscribed', WebhookContact>;
export type WebhookTestEvent = EventOf<'webhook.test', { message: string }>;

/** Any delivery's body. Narrow it with `switch (event.type)`. */
export type WebhookEvent =
  | LeadCreatedEvent
  | ContactCreatedEvent
  | TaskCreatedEvent
  | TaskCompletedEvent
  | DealCreatedEvent
  | DealStageChangedEvent
  | OrderCreatedEvent
  | OrderPaidEvent
  | OrderRefundedEvent
  | BookingCreatedEvent
  | BookingRescheduledEvent
  | BookingCancelledEvent
  | BroadcastSentEvent
  | ContactUnsubscribedEvent
  | WebhookTestEvent;

/** Request headers in any common shape: `Headers`, Node's `IncomingHttpHeaders`, a plain object. */
export type WebhookHeaders =
  | Headers
  | Record<string, string | string[] | undefined>
  | { get(name: string): string | null };

export interface VerifyWebhookOptions {
  /** The raw request body, exactly as received (not re-serialized JSON). */
  payload: string | Uint8Array | ArrayBuffer;
  headers: WebhookHeaders;
  /** The endpoint's signing secret, `whsec_...`. */
  secret: string;
  /** How far the timestamp may be from now, either way (default 300 seconds). */
  toleranceSeconds?: number;
  /** The current time (for tests). */
  now?: Date;
  /**
   * WebCrypto to use; `globalThis.crypto` by default.
   */
  crypto?: Crypto;
}

const hasGet = (
  headers: WebhookHeaders,
): headers is Headers | { get(name: string): string | null } => typeof headers.get === 'function';

function header(headers: WebhookHeaders, name: string): string | undefined {
  if (hasGet(headers)) return headers.get(name) ?? undefined;
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  const value = key === undefined ? undefined : headers[key];
  return Array.isArray(value) ? value.join(' ') : value;
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Constant time for equal lengths (the length of an HMAC isn't a secret). */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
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
export async function verifyWebhook(options: VerifyWebhookOptions): Promise<WebhookEvent> {
  const { secret, toleranceSeconds = 300 } = options;
  const id = header(options.headers, 'webhook-id');
  const timestamp = header(options.headers, 'webhook-timestamp');
  const signatures = header(options.headers, 'webhook-signature');
  if (!id || !timestamp || !signatures) {
    throw new WebhookVerificationError(
      'Missing webhook-id, webhook-timestamp or webhook-signature',
    );
  }
  if (!/^\d{1,15}$/.test(timestamp))
    throw new WebhookVerificationError('Invalid webhook-timestamp');
  const now = Math.floor((options.now ?? new Date()).getTime() / 1000);
  if (Math.abs(now - Number(timestamp)) > toleranceSeconds) {
    throw new WebhookVerificationError('Webhook timestamp is outside the tolerance');
  }

  const subtle = (options.crypto ?? (globalThis as { crypto?: Crypto }).crypto)?.subtle;
  if (!subtle) throw new WebhookVerificationError('WebCrypto is not available: pass `crypto`');
  let keyBytes: Uint8Array<ArrayBuffer>;
  try {
    keyBytes = base64ToBytes(secret.startsWith('whsec_') ? secret.slice(6) : secret);
  } catch {
    throw new WebhookVerificationError('The secret is not a valid whsec_ secret');
  }
  if (keyBytes.length === 0) throw new WebhookVerificationError('The secret is empty');

  const body =
    typeof options.payload === 'string'
      ? options.payload
      : decoder.decode(
          options.payload instanceof ArrayBuffer
            ? new Uint8Array(options.payload)
            : options.payload,
        );
  const key = await subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const expected = new Uint8Array(
    await subtle.sign('HMAC', key, encoder.encode(`${id}.${timestamp}.${body}`)),
  );

  let valid = false;
  for (const entry of signatures.split(' ')) {
    const comma = entry.indexOf(',');
    if (comma < 0 || entry.slice(0, comma) !== 'v1') continue;
    let given: Uint8Array;
    try {
      given = base64ToBytes(entry.slice(comma + 1));
    } catch {
      continue;
    }
    // Keep checking after a match so timing doesn't reveal which entry matched.
    if (timingSafeEqual(given, expected)) valid = true;
  }
  if (!valid) throw new WebhookVerificationError('No matching webhook signature');

  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the signature over this body was verified above
    return JSON.parse(body) as WebhookEvent;
  } catch {
    throw new WebhookVerificationError('The webhook payload is not JSON');
  }
}

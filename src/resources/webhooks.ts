/**
 * Webhook endpoints (Zapier, Make, your server) and their deliveries. Needs `integration:manage`
 * (write keys have it). Verify deliveries with `verifyWebhook`.
 */
import { type RequestOptions, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';
import type { WebhookEventType } from '../webhooks-verify.ts';

/** Events an endpoint can subscribe to (`webhook.test` is sent on demand only). */
export type WebhookSubscribableEvent = Exclude<WebhookEventType, 'webhook.test'>;

export interface WebhookEndpoint {
  id: string;
  url: string;
  description: string;
  events: WebhookSubscribableEvent[];
  /** `whsec_...`: the signing secret for `verifyWebhook`. */
  secret: string;
  enabled: boolean;
  /** Why it's off: `manual` or `failing` (three days of failures). */
  disabledReason: string | null;
  failingSince: IsoDateTime | null;
  lastDelivery: { status: string; at: IsoDateTime; httpStatus: number | null } | null;
  createdAt: IsoDateTime;
}

export interface WebhookList {
  webhooks: WebhookEndpoint[];
  /** The plan includes integrations. */
  enabled: boolean;
  /** Every event an endpoint can subscribe to. */
  events: WebhookSubscribableEvent[];
  /** Most endpoints a workspace can have. */
  max: number;
}

export interface WebhookInput {
  /** A public https address. */
  url: string;
  /** Up to 120 characters. */
  description: string;
  events: WebhookSubscribableEvent[];
}

export interface WebhookDelivery {
  id: string;
  topic: string;
  status: 'pending' | 'succeeded' | 'failed';
  attempts: number;
  httpStatus: number | null;
  error: string | null;
  /** The body that was (or will be) sent. */
  payload: unknown;
  createdAt: IsoDateTime;
  deliveredAt: IsoDateTime | null;
  nextAttemptAt: IsoDateTime | null;
}

/** `zixip.webhooks.deliveries`. */
export class WebhookDeliveries extends APIResource {
  /** The endpoint's latest 50 deliveries, newest first. */
  async list(endpointId: string, options?: RequestOptions): Promise<WebhookDelivery[]> {
    const res = await this.getJson<{ deliveries: WebhookDelivery[] }>(
      path`/webhooks/${endpointId}/deliveries`,
      undefined,
      options,
    );
    return res.deliveries;
  }

  /** Sends a failed delivery again from the start of the retry schedule. */
  async retry(
    endpointId: string,
    deliveryId: string,
    options?: RequestOptions,
  ): Promise<{ id: string }> {
    const res = await this.send<{ delivery: { id: string } }>(
      'POST',
      path`/webhooks/${endpointId}/deliveries/${deliveryId}/retry`,
      {},
      options,
    );
    return res.delivery;
  }
}

/** `zixip.webhooks`. */
export class Webhooks extends APIResource {
  readonly deliveries = new WebhookDeliveries(this.core);

  /** The workspace's endpoints, the events available and the plan's limit. */
  list(options?: RequestOptions): Promise<WebhookList> {
    return this.getJson('/webhooks', undefined, options);
  }

  /**
   * Adds an endpoint. Keep the returned `secret` to verify deliveries.
   * @example
   * const { id, secret } = await zixip.webhooks.create({
   *   url: 'https://example.com/hooks/zixip',
   *   description: 'CRM sync',
   *   events: ['lead.created', 'contact.created'],
   * });
   */
  async create(
    input: WebhookInput & { enabled?: boolean },
    options?: RequestOptions,
  ): Promise<{ id: string; secret: string }> {
    const res = await this.send<{ webhook: { id: string; secret: string } }>(
      'POST',
      '/webhooks',
      { body: input },
      options,
    );
    return res.webhook;
  }

  /** Replaces an endpoint's address, description, events and on/off state. */
  async update(
    endpointId: string,
    input: WebhookInput & { enabled: boolean },
    options?: RequestOptions,
  ): Promise<{ id: string }> {
    const res = await this.send<{ webhook: { id: string } }>(
      'PUT',
      path`/webhooks/${endpointId}`,
      { body: input },
      options,
    );
    return res.webhook;
  }

  /** Removes an endpoint. */
  async delete(
    endpointId: string,
    options?: RequestOptions,
  ): Promise<{ id: string; deleted: true }> {
    const res = await this.send<{ webhook: { id: string; deleted: true } }>(
      'DELETE',
      path`/webhooks/${endpointId}`,
      {},
      options,
    );
    return res.webhook;
  }

  /** Queues a `webhook.test` delivery to the endpoint. */
  async test(endpointId: string, options?: RequestOptions): Promise<{ id: string | null }> {
    const res = await this.send<{ delivery: { id: string | null } }>(
      'POST',
      path`/webhooks/${endpointId}/test`,
      {},
      options,
    );
    return res.delivery;
  }
}

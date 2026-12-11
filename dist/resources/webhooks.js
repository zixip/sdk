/**
 * Webhook endpoints (Zapier, Make, your server) and their deliveries. Needs `integration:manage`
 * (write keys have it). Verify deliveries with `verifyWebhook`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.webhooks.deliveries`. */
export class WebhookDeliveries extends APIResource {
    /** The endpoint's latest 50 deliveries, newest first. */
    async list(endpointId, options) {
        const res = await this.getJson(path `/webhooks/${endpointId}/deliveries`, undefined, options);
        return res.deliveries;
    }
    /** Sends a failed delivery again from the start of the retry schedule. */
    async retry(endpointId, deliveryId, options) {
        const res = await this.send('POST', path `/webhooks/${endpointId}/deliveries/${deliveryId}/retry`, {}, options);
        return res.delivery;
    }
}
/** `zixip.webhooks`. */
export class Webhooks extends APIResource {
    deliveries = new WebhookDeliveries(this.core);
    /** The workspace's endpoints, the events available and the plan's limit. */
    list(options) {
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
    async create(input, options) {
        const res = await this.send('POST', '/webhooks', { body: input }, options);
        return res.webhook;
    }
    /** Replaces an endpoint's address, description, events and on/off state. */
    async update(endpointId, input, options) {
        const res = await this.send('PUT', path `/webhooks/${endpointId}`, { body: input }, options);
        return res.webhook;
    }
    /** Removes an endpoint. */
    async delete(endpointId, options) {
        const res = await this.send('DELETE', path `/webhooks/${endpointId}`, {}, options);
        return res.webhook;
    }
    /** Queues a `webhook.test` delivery to the endpoint. */
    async test(endpointId, options) {
        const res = await this.send('POST', path `/webhooks/${endpointId}/test`, {}, options);
        return res.delivery;
    }
}
//# sourceMappingURL=webhooks.js.map
/* oxlint-disable no-console -- an example prints what it did */
/**
 * Receives Zixip webhooks and checks their signature (no API key: the endpoint's signing secret,
 * `whsec_…`, shown when you add the endpoint). Runs on Bun; the same code works in Workers, Deno
 * and Node 20+ with any framework that gives you the raw body.
 *
 *   ZIXIP_WEBHOOK_SECRET=whsec_… bun packages/sdk/examples/webhook-receiver.ts
 *
 * After publishing: `import { verifyWebhook } from '@zixip/sdk/webhooks'` (it pulls in nothing else).
 */
import { WebhookVerificationError } from '../src/errors.ts';
import { verifyWebhook } from '../src/webhooks-verify.ts';

const secret = process.env.ZIXIP_WEBHOOK_SECRET ?? '';

const server = Bun.serve({
  port: Number(process.env.PORT ?? 8787),
  async fetch(request) {
    if (request.method !== 'POST') return new Response('POST webhooks here', { status: 405 });
    try {
      const event = await verifyWebhook({
        payload: await request.text(), // the raw body, not re-serialized JSON
        headers: request.headers,
        secret,
      });
      if (event.type === 'lead.created') console.log('New lead', event.data.contact);
      else if (event.type === 'order.created') console.log('New order', event.data);
      else console.log(event.type);
      return new Response(null, { status: 204 });
    } catch (error) {
      if (error instanceof WebhookVerificationError)
        return new Response('Bad signature', { status: 400 });
      throw error;
    }
  },
});
console.log(`Listening on ${server.url}`);

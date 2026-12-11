import { createHmac, randomBytes } from 'node:crypto';
import { describe, expect, test } from 'bun:test';
import { WebhookVerificationError, Zixip, verifyWebhook } from './index.ts';

/** Signs exactly like apps/api/src/modules/webhooks/signing.ts. */
function sign(secret: string, id: string, timestamp: number, body: string): string {
  const key = Buffer.from(secret.slice('whsec_'.length), 'base64');
  return `v1,${createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')}`;
}

const secret = `whsec_${randomBytes(24).toString('base64')}`;
const now = new Date('2026-12-02T12:00:00Z');
const ts = Math.floor(now.getTime() / 1000);
const id = '0193a5b4-0000-7000-8000-0000000000ee';
const body = JSON.stringify({
  type: 'lead.created',
  timestamp: now.toISOString(),
  data: {
    id: 'l1',
    kind: 'form',
    answers: { email: 'ana@example.com' },
    fields: [{ id: 'email', label: 'Email', kind: 'email', value: 'ana@example.com' }],
    contact: null,
  },
});

const headers = (signature = sign(secret, id, ts, body), timestamp = ts) => ({
  'webhook-id': id,
  'webhook-timestamp': String(timestamp),
  'webhook-signature': signature,
});

async function failure(promise: Promise<unknown>): Promise<WebhookVerificationError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(WebhookVerificationError);
  return error as WebhookVerificationError;
}

describe('verifyWebhook', () => {
  test('accepts a valid delivery and returns the typed event', async () => {
    const event = await verifyWebhook({ payload: body, headers: headers(), secret, now });
    expect(event.type).toBe('lead.created');
    if (event.type === 'lead.created') expect(event.data.answers.email).toBe('ana@example.com');
  });

  test('accepts Headers, bytes and the static on the client', async () => {
    const event = await Zixip.verifyWebhook({
      payload: new TextEncoder().encode(body),
      headers: new Headers(headers()),
      secret,
      now,
    });
    expect(event.type).toBe('lead.created');
  });

  test('accepts uppercase header names (Node-style objects)', async () => {
    const h = Object.fromEntries(Object.entries(headers()).map(([k, v]) => [k.toUpperCase(), v]));
    await verifyWebhook({ payload: body, headers: h, secret, now });
  });

  test('refuses a tampered body', async () => {
    const tampered = body.replace('ana@example.com', 'eve@example.com');
    const error = await failure(
      verifyWebhook({ payload: tampered, headers: headers(), secret, now }),
    );
    expect(error.code).toBe('webhook_verification_failed');
  });

  test('refuses the wrong secret', async () => {
    const other = `whsec_${randomBytes(24).toString('base64')}`;
    await failure(verifyWebhook({ payload: body, headers: headers(), secret: other, now }));
  });

  test('refuses an old timestamp and one from the future', async () => {
    const old = ts - 301;
    await failure(
      verifyWebhook({
        payload: body,
        headers: headers(sign(secret, id, old, body), old),
        secret,
        now,
      }),
    );
    const future = ts + 301;
    await failure(
      verifyWebhook({
        payload: body,
        headers: headers(sign(secret, id, future, body), future),
        secret,
        now,
      }),
    );
    // Within a custom tolerance it's fine.
    await verifyWebhook({
      payload: body,
      headers: headers(sign(secret, id, old, body), old),
      secret,
      now,
      toleranceSeconds: 600,
    });
  });

  test('accepts any of several space-separated signatures', async () => {
    const rotated = `whsec_${randomBytes(24).toString('base64')}`;
    const signature = `${sign(rotated, id, ts, body)} v1a,abc ${sign(secret, id, ts, body)}`;
    const event = await verifyWebhook({ payload: body, headers: headers(signature), secret, now });
    expect(event.type).toBe('lead.created');
    await failure(
      verifyWebhook({ payload: body, headers: headers(sign(rotated, id, ts, body)), secret, now }),
    );
  });

  test('refuses missing headers and junk signatures', async () => {
    await failure(verifyWebhook({ payload: body, headers: {}, secret, now }));
    await failure(
      verifyWebhook({ payload: body, headers: headers('v1,not base64!!'), secret, now }),
    );
    await failure(verifyWebhook({ payload: body, headers: headers('v2,abc'), secret, now }));
  });
});

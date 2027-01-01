import { describe, expect, test } from 'bun:test';
import {
  ConflictError,
  type EmailView,
  LimitReachedError,
  type MailSettings,
  PermissionError,
  ValidationError,
  Zixip,
  type ZixipError,
} from './index.ts';

const ORG = '0193a5b4-0000-7000-8000-000000000001';
const KEY = `zx_live_abcd1234_${'x'.repeat(43)}`;
const BASE = `https://app.zixip.com/api/orgs/${ORG}`;

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

/** A fetch double answering every request from `responders`, in order. */
function mockFetch(...responders: ((call: Call) => Response)[]) {
  const calls: Call[] = [];
  let i = 0;
  const fetch = async (input: string, init: RequestInit): Promise<Response> => {
    const call: Call = {
      url: input,
      method: init.method ?? 'GET',
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const responder = responders[Math.min(i++, responders.length - 1)];
    if (!responder) throw new Error(`unexpected request ${input}`);
    return responder(call);
  };
  return { fetch, calls };
}

const client = (fetch: ReturnType<typeof mockFetch>['fetch']) =>
  new Zixip({ apiKey: KEY, orgId: ORG, fetch, maxRetries: 2 });

const EMAIL: EmailView = {
  id: 'e1',
  direction: 'out',
  status: 'queued',
  from: '"Ana Ríos at Café Luna" <cafeluna@mail.zixip.com>',
  to: 'omar@cafe.example',
  subject: 'Prices',
  body: 'Hi Omar',
  broadcastId: null,
  inReplyToId: null,
  sentBy: { id: 'u1', name: 'Ana Ríos', email: 'ana@cafeluna.com' },
  error: null,
  sentAt: null,
  createdAt: '2026-12-02T15:00:00.000Z',
};

describe('contacts.emails', () => {
  test('list reads the thread', async () => {
    const m = mockFetch(() => json({ emails: [EMAIL] }));
    expect(await client(m.fetch).contacts.emails.list('c1')).toEqual([EMAIL]);
    expect(m.calls[0]).toMatchObject({ method: 'GET', url: `${BASE}/contacts/c1/emails` });
  });

  test('send posts the email and resolves to it, queued', async () => {
    const m = mockFetch(() => json({ email: EMAIL }, 201));
    const email = await client(m.fetch).contacts.emails.send('c1', {
      subject: 'Prices',
      body: 'Hi Omar',
      fromName: 'Ana',
      completeTaskId: 't1',
    });
    expect(email).toEqual(EMAIL);
    expect(m.calls[0]).toMatchObject({
      method: 'POST',
      url: `${BASE}/contacts/c1/emails`,
      body: { subject: 'Prices', body: 'Hi Omar', fromName: 'Ana', completeTaskId: 't1' },
    });
    // With an API key every write carries an idempotency key: the API never sends it twice.
    expect(m.calls[0]?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('reply threads onto an earlier email', async () => {
    const m = mockFetch(() => json({ email: { ...EMAIL, inReplyToId: 'e0' } }, 201));
    await client(m.fetch).contacts.emails.reply('c1', 'e0', { subject: 'Re: Hi', body: 'Sure' });
    expect(m.calls[0]?.body).toEqual({ subject: 'Re: Hi', body: 'Sure', inReplyToId: 'e0' });
  });

  test('a 503 on send is retried with the same key (the API answers a repeat, never resends)', async () => {
    const m = mockFetch(
      () => json({ error: 'internal' }, 503, { 'retry-after': '0' }),
      () => json({ email: EMAIL }, 201),
    );
    await client(m.fetch).contacts.emails.send('c1', { subject: 'Hi', body: 'Hi' });
    expect(m.calls).toHaveLength(2);
    expect(m.calls[1]?.headers['idempotency-key']).toBe(m.calls[0]?.headers['idempotency-key']);
  });

  test('refusals come back typed, with the reason and field reachable', async () => {
    const m = mockFetch(
      () =>
        json(
          {
            error: 'conflict',
            message: 'We don’t send to this address any more',
            details: { field: 'to', reason: 'bounce' },
          },
          409,
        ),
      () =>
        json(
          {
            error: 'forbidden',
            message: 'Email isn’t set up on this server',
            details: { reason: 'mail_not_configured' },
          },
          403,
        ),
      () =>
        json(
          {
            error: 'invalid_input',
            message: 'Verify that domain first',
            details: { field: 'from' },
          },
          400,
        ),
      () =>
        json(
          {
            error: 'limit_reached',
            details: { limit: 'mail.monthly_max', max: 0, used: 0 },
          },
          409,
        ),
    );
    const zixip = client(m.fetch);
    const attempt = () =>
      zixip.contacts.emails.send('c1', { subject: 'Hi', body: 'Hi' }).then(
        () => {
          throw new Error('expected a refusal');
        },
        (e: unknown) => e as ZixipError,
      );

    const suppressed = await attempt();
    expect(suppressed).toBeInstanceOf(ConflictError);
    expect(suppressed).not.toBeInstanceOf(LimitReachedError);
    expect(suppressed.reason).toBe('bounce');
    expect(suppressed.field).toBe('to');

    const off = await attempt();
    expect(off).toBeInstanceOf(PermissionError);
    expect(off.reason).toBe('mail_not_configured');

    const from = await attempt();
    expect(from).toBeInstanceOf(ValidationError);
    expect(from.field).toBe('from');
    expect(from.reason).toBeUndefined();

    const limit = await attempt();
    expect(limit).toBeInstanceOf(LimitReachedError);
    expect(limit.details).toEqual({ limit: 'mail.monthly_max', max: 0, used: 0 });
  });
});

describe('mail', () => {
  test('prepare a review link with the current rule and draft revisions', async () => {
    const params = { subject: 'Order received', body: 'Thank you!', version: 'v1', draftId: 'old' };
    const draft = {
      ...params,
      event: 'order_received' as const,
      from: null,
      draftId: 'current',
      reviewUrl: 'https://app.example/settings',
    };
    const m = mockFetch(
      () => json({ flows: [], drafts: [] }),
      () => json({ draft }),
    );
    const flows = client(m.fetch).mail.flows;
    expect(await flows.list()).toEqual({ flows: [], drafts: [] });
    expect(await flows.draft('order_received', params)).toEqual(draft);
    expect(m.calls.map((c) => [c.method, c.url])).toEqual([
      ['GET', BASE + '/mail/flow-drafts'],
      ['PUT', BASE + '/mail/flow-drafts/order_received'],
    ]);
    expect(m.calls[1]?.body).toEqual(params);
  });
  test('settings returns the whole response', async () => {
    const settings: MailSettings = {
      usage: { sentThisMonth: 3, monthlyMax: 500, domains: 0, domainsMax: 1 },
      defaultFrom: 'cafeluna@mail.zixip.com',
      defaultFromName: 'Ana at Café Luna',
      domains: [],
      enabled: true,
      canManage: true,
    };
    const m = mockFetch(() => json(settings));
    expect(await client(m.fetch).mail.settings()).toEqual(settings);
    expect(m.calls[0]).toMatchObject({ method: 'GET', url: `${BASE}/mail` });
  });

  test('domains: add, check and remove', async () => {
    const records = ['a', 'b', 'c'].map((t) => ({
      type: 'CNAME' as const,
      name: `${t}._domainkey.cafeluna.com`,
      value: `${t}.dkim.amazonses.com`,
    }));
    const m = mockFetch(
      () => json({ domain: { id: 'd1', domain: 'cafeluna.com', status: 'pending', records } }, 201),
      () =>
        json({
          domain: {
            id: 'd1',
            domain: 'cafeluna.com',
            status: 'verified',
            records,
            verifiedAt: '2026-12-02T15:00:00.000Z',
            lastCheckedAt: '2026-12-02T15:00:00.000Z',
          },
        }),
      () => json({ domain: { id: 'd1', domain: 'cafeluna.com', deleted: true } }),
    );
    const zixip = client(m.fetch);
    const added = await zixip.mail.domains.add('cafeluna.com');
    expect(added.records).toHaveLength(3);
    expect((await zixip.mail.domains.check('d1')).status).toBe('verified');
    expect(await zixip.mail.domains.remove('d1')).toEqual({
      id: 'd1',
      domain: 'cafeluna.com',
      deleted: true,
    });
    expect(m.calls.map((c) => `${c.method} ${c.url.slice(BASE.length)}`)).toEqual([
      'POST /mail/domains',
      'POST /mail/domains/d1/check',
      'DELETE /mail/domains/d1',
    ]);
    expect(m.calls[0]?.body).toEqual({ domain: 'cafeluna.com' });
  });
});

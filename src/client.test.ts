import { describe, expect, test } from 'bun:test';
import {
  AuthenticationError,
  ConflictError,
  EntitlementError,
  LimitReachedError,
  NotFoundError,
  PermissionError,
  RateLimitError,
  ServerError,
  VERSION,
  TimeoutError,
  ApiConnectionError,
  ValidationError,
  Zixip,
  ZixipError,
  buildQuery,
  createClient,
} from './index.ts';

const ORG = '0193a5b4-0000-7000-8000-000000000001';
const KEY = `zx_live_abcd1234_${'x'.repeat(43)}`;

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

type Responder = (call: Call) => Response | Promise<Response>;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

const WHOAMI = {
  key: {
    id: 'k1',
    name: 'Script',
    prefix: 'zx_live_abcd1234',
    access: 'write',
    permissions: ['lead:read'],
    expiresAt: null,
  },
  org: { id: ORG, name: 'Café Luna', handle: 'cafeluna', brand: 'zixip' },
};

/** A fetch double: answers `/key` with WHOAMI and everything else from `responders`, in order. */
function mockFetch(...responders: Responder[]) {
  const calls: Call[] = [];
  let i = 0;
  const fetch = async (input: string, init: RequestInit): Promise<Response> => {
    const headers = Object.fromEntries(new Headers(init.headers).entries());
    const call: Call = {
      url: input,
      method: init.method ?? 'GET',
      headers,
      body: typeof init.body === 'string' ? init.body : undefined,
    };
    calls.push(call);
    if (new URL(input).pathname.endsWith('/key')) return json(WHOAMI);
    const responder = responders[Math.min(i++, responders.length - 1)];
    if (!responder) throw new Error(`unexpected request ${input}`);
    return responder(call);
  };
  return { fetch, calls, apiCalls: () => calls.filter((c) => !c.url.endsWith('/key')) };
}

const client = (fetch: ReturnType<typeof mockFetch>['fetch'], extra = {}) =>
  new Zixip({ apiKey: KEY, fetch, ...extra });

describe('requests', () => {
  test('sends the bearer key to the default base URL under the org', async () => {
    const m = mockFetch(() => json({ contact: { id: 'c1' } }, 201));
    const zixip = client(m.fetch, { orgId: ORG });
    const result = await zixip.contacts.create({ name: 'Ana', email: 'ana@example.com' });
    expect(result).toEqual({ id: 'c1' });
    const [call] = m.calls;
    expect(call?.url).toBe(`https://app.zixip.com/api/orgs/${ORG}/contacts`);
    expect(call?.method).toBe('POST');
    expect(call?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(call?.headers['content-type']).toBe('application/json');
    expect(JSON.parse(call?.body ?? '')).toEqual({
      name: 'Ana',
      email: 'ana@example.com',
      phone: '',
      company: '',
      tags: [],
    });
  });

  test('brand, inferred brand and baseUrl pick the host', () => {
    const f = mockFetch().fetch;
    expect(new Zixip({ fetch: f }).baseUrl).toBe('https://app.zixip.com/api');
    expect(new Zixip({ brand: 'untura', fetch: f }).baseUrl).toBe('https://partners.untura.co/api');
    expect(new Zixip({ apiKey: 'ut_live_x', fetch: f }).baseUrl).toBe(
      'https://partners.untura.co/api',
    );
    expect(createClient({ baseUrl: 'http://localhost:3000/api/', fetch: f }).baseUrl).toBe(
      'http://localhost:3000/api',
    );
  });

  test('encodes path segments', async () => {
    const m = mockFetch(() => json({ contact: { id: 'a/b' } }));
    await client(m.fetch, { orgId: ORG }).contacts.get('a/b?x');
    expect(m.calls[0]?.url).toBe(`https://app.zixip.com/api/orgs/${ORG}/contacts/a%2Fb%3Fx`);
  });

  test('resolves the org once from GET /key and caches it', async () => {
    const m = mockFetch(() => json({ links: [] }));
    const zixip = client(m.fetch);
    await Promise.all([zixip.links.list(), zixip.links.list()]);
    await zixip.links.list();
    expect(m.calls.filter((c) => c.url.endsWith('/key'))).toHaveLength(1);
    expect(m.apiCalls().map((c) => c.url)).toEqual(
      Array(3).fill(`https://app.zixip.com/api/orgs/${ORG}/links`),
    );
    expect(await zixip.orgId()).toBe(ORG);
  });

  test('whoami returns the key and its workspace', async () => {
    const m = mockFetch();
    expect(await client(m.fetch).whoami()).toEqual(WHOAMI as never);
  });

  test('a session without orgId fails clearly', async () => {
    const zixip = new Zixip({ fetch: mockFetch().fetch, credentials: 'include' });
    const error = await zixip.links.list().catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'missing_org_id' });
  });

  test('serializes queries: skips undefined, joins arrays, ISO dates, filters', async () => {
    expect(
      buildQuery({ a: 'x y', b: undefined, c: null, d: ['1', 2], e: new Date(0), f: true, g: [] }),
    ).toBe('?a=x+y&d=1%2C2&e=1970-01-01T00%3A00%3A00.000Z&f=true');

    const m = mockFetch(() => json({}));
    const zixip = client(m.fetch, { orgId: ORG });
    await zixip.analytics.breakdown({
      interval: 'mtd',
      country: { not: ['US', 'CO'] },
      channel: 'nfc',
      os: ['ios', 'android'],
      links: ['l1', 'l2'],
    });
    const url = new URL(m.calls[0]!.url);
    expect(url.pathname).toBe(`/api/orgs/${ORG}/stats/breakdown`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      interval: 'mtd',
      country: '!US,CO',
      channel: 'nfc',
      os: 'ios,android',
      links: 'l1,l2',
    });
  });

  test('contacts.list sends filters and maps the page', async () => {
    const m = mockFetch(() =>
      json({
        contacts: [{ id: 'c1' }],
        next: null,
        total: 1,
        enabled: true,
        canWrite: true,
        canExport: false,
      }),
    );
    const page = await client(m.fetch, { orgId: ORG }).contacts.list({
      stage: 'new',
      from: new Date('2026-01-01T00:00:00Z'),
      sort: 'name',
    });
    expect(page).toEqual({
      data: [{ id: 'c1' }] as never,
      nextCursor: null,
      hasMore: false,
      total: 1,
      enabled: true,
      canWrite: true,
      canExport: false,
    });
    const url = new URL(m.calls[0]!.url);
    expect(url.searchParams.get('stage')).toBe('new');
    expect(url.searchParams.get('from')).toBe('2026-01-01T00:00:00.000Z');
    expect(url.searchParams.get('sort')).toBe('name');
    expect(url.searchParams.has('cursor')).toBe(false);
  });

  test('returns CSV exports as text', async () => {
    const csv = '﻿name,email\r\nAna,ana@example.com\r\n';
    const m = mockFetch(
      () => new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8' } }),
    );
    const text = await client(m.fetch, { orgId: ORG }).contacts.exportCsv({
      fields: ['name', 'email'],
    });
    expect(text).toBe(csv);
    expect(new URL(m.calls[0]!.url).searchParams.get('fields')).toBe('name,email');
    expect(m.calls[0]?.headers.accept).toContain('text/csv');
  });

  test('imports a CSV string as text/csv', async () => {
    const result = { rows: 1, created: 1, updated: 0, skipped: 0, errors: [], dropped: [] };
    const m = mockFetch(() => json({ import: result }));
    const csv = 'name,email\nAna,ana@example.com';
    expect(await client(m.fetch, { orgId: ORG }).contacts.import(csv)).toEqual(result);
    expect(m.calls[0]?.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(m.calls[0]?.body).toBe(csv);
  });

  test('sends Dates in bodies as ISO strings', async () => {
    const m = mockFetch(() => json({ task: { id: 't1' } }, 201));
    await client(m.fetch, { orgId: ORG }).contacts.followUp('c1', {
      title: 'Call back',
      dueAt: new Date('2026-12-04T15:00:00Z'),
    });
    expect(m.calls[0]?.url).toEndWith('/tasks');
    expect(JSON.parse(m.calls[0]!.body!)).toEqual({
      kind: 'follow_up',
      title: 'Call back',
      dueAt: '2026-12-04T15:00:00.000Z',
      contactId: 'c1',
    });
  });

  test('deals.lose and tasks.reopen send the right bodies', async () => {
    const m = mockFetch(
      () => json({ deal: { id: 'd1', stage: 'lost' } }),
      () => json({ task: { id: 't1' }, followUp: null }),
    );
    const zixip = client(m.fetch, { orgId: ORG });
    await zixip.deals.lose('d1', 'Too expensive');
    expect(await zixip.tasks.reopen('t1')).toEqual({ id: 't1' } as never);
    expect(m.calls[0]?.method).toBe('PUT');
    expect(m.calls[0]?.url).toEndWith('/deals/d1/stage');
    expect(JSON.parse(m.calls[0]!.body!)).toEqual({ stage: 'lost', lostReason: 'Too expensive' });
    expect(JSON.parse(m.calls[1]!.body!)).toEqual({ done: false });
  });
});

describe('errors', () => {
  const cases: [number, Record<string, unknown>, new (...args: never[]) => ZixipError][] = [
    [
      400,
      { error: 'invalid_input', message: 'Invalid input', details: [{ path: ['email'] }] },
      ValidationError,
    ],
    [401, { error: 'invalid_api_key' }, AuthenticationError],
    [403, { error: 'forbidden' }, PermissionError],
    [
      403,
      {
        error: 'entitlement_required',
        message: 'Needs api.enabled',
        details: { entitlement: 'api.enabled' },
      },
      EntitlementError,
    ],
    [404, { error: 'not_found' }, NotFoundError],
    [409, { error: 'conflict', details: { field: 'email', contactId: 'c9' } }, ConflictError],
    [
      409,
      { error: 'limit_reached', details: { limit: 'contacts.max', max: 100 } },
      LimitReachedError,
    ],
    [413, { error: 'too_large' }, ValidationError],
    [429, { error: 'rate_limited' }, RateLimitError],
    [500, { error: 'internal' }, ServerError],
  ];

  for (const [status, body, Class] of cases) {
    test(`${status} ${String(body.error)} → ${Class.name}`, async () => {
      const m = mockFetch(() =>
        json(body, status, { 'x-request-id': 'req-1', 'retry-after': '1' }),
      );
      const zixip = client(m.fetch, { orgId: ORG, maxRetries: 0 });
      const error = await zixip.contacts.get('c1').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Class);
      expect(error).toBeInstanceOf(ZixipError);
      const e = error as ZixipError;
      expect(e.status).toBe(status);
      expect(e.code).toBe(String(body.error));
      expect(e.details).toEqual(body.details);
      expect(e.requestId).toBe('req-1');
      expect(e.name).toBe(Class.name);
      if (typeof body.message === 'string') expect(e.message).toBe(body.message);
    });
  }

  test('EntitlementError names the entitlement; RateLimitError the wait', async () => {
    const m = mockFetch(
      () => json({ error: 'entitlement_required', details: { entitlement: 'leads.enabled' } }, 403),
      () => json({ error: 'rate_limited' }, 429, { 'retry-after': '42' }),
      () => json({ error: 'quota_exceeded', details: { scope: 'member', max: 5000 } }, 429),
      () => json({ error: 'quota_exceeded', details: { max: 10000 } }, 429),
    );
    const zixip = client(m.fetch, { orgId: ORG, maxRetries: 0 });
    const a = (await zixip.tasks.list().catch((e: unknown) => e)) as EntitlementError;
    expect(a.entitlement).toBe('leads.enabled');
    const b = (await zixip.tasks.list().catch((e: unknown) => e)) as RateLimitError;
    expect(b.retryAfter).toBe(42);
    expect([b.quotaExceeded, b.scope]).toEqual([false, undefined]);
    const c = (await zixip.tasks.list().catch((e: unknown) => e)) as RateLimitError;
    expect(c).toBeInstanceOf(RateLimitError);
    expect([c.quotaExceeded, c.scope]).toEqual([true, 'member']);
    const d = (await zixip.tasks.list().catch((e: unknown) => e)) as RateLimitError;
    expect(d.scope).toBe('workspace');
  });

  test('a non-JSON error body becomes the message', async () => {
    const m = mockFetch(() => new Response('Bad gateway', { status: 502 }));
    const error = (await client(m.fetch, { orgId: ORG, maxRetries: 0 })
      .links.list()
      .catch((e: unknown) => e)) as ZixipError;
    expect(error).toBeInstanceOf(ServerError);
    expect(error.message).toBe('Bad gateway');
  });
});

describe('retries', () => {
  test('retries 429 after retry-after', async () => {
    const m = mockFetch(
      () => json({ error: 'rate_limited' }, 429, { 'retry-after': '0' }),
      () => json({ links: [{ id: 'l1' }] }),
    );
    const links = await client(m.fetch, { orgId: ORG }).links.list();
    expect(links).toEqual([{ id: 'l1' }] as never);
    expect(m.calls).toHaveLength(2);
  });

  test('retries 429 even for a POST without an idempotency key', async () => {
    const m = mockFetch(
      () => json({ error: 'rate_limited' }, 429, { 'retry-after': '0' }),
      () => json({ contact: { id: 'c1' } }, 201),
    );
    await client(m.fetch, { orgId: ORG }).contacts.create({ email: 'a@b.co' });
    expect(m.calls).toHaveLength(2);
  });

  test('gives up when retry-after is longer than a minute', async () => {
    const m = mockFetch(() => json({ error: 'rate_limited' }, 429, { 'retry-after': '120' }));
    const error = await client(m.fetch, { orgId: ORG })
      .links.list()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitError);
    expect(m.calls).toHaveLength(1);
  });

  test('retries a GET on 503 with backoff, up to maxRetries', async () => {
    const m = mockFetch(() => json({ error: 'internal' }, 503, { 'retry-after': '0' }));
    const error = await client(m.fetch, { orgId: ORG, maxRetries: 2 })
      .links.list()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServerError);
    expect(m.calls).toHaveLength(3);
  });

  test('recovers from a 503 then succeeds', async () => {
    const m = mockFetch(
      () => json({ error: 'internal' }, 503, { 'retry-after': '0' }),
      () => json({ links: [] }),
    );
    expect(await client(m.fetch, { orgId: ORG }).links.list()).toEqual([]);
    expect(m.calls).toHaveLength(2);
  });

  test('with a session, a POST the route does not keep by key is not retried on 503', async () => {
    const m = mockFetch(() => json({ error: 'internal' }, 503, { 'retry-after': '0' }));
    const error = await new Zixip({ fetch: m.fetch, orgId: ORG, credentials: 'include' }).contacts
      .create({ email: 'a@b.co' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServerError);
    expect(m.calls).toHaveLength(1);
    expect(m.calls[0]?.headers['idempotency-key']).toBeUndefined();
  });

  test('with an API key, every POST carries a key and is retried with it', async () => {
    const m = mockFetch(
      () => json({ error: 'internal' }, 503, { 'retry-after': '0' }),
      () => json({ contact: { id: 'c1' } }, 201),
    );
    await client(m.fetch, { orgId: ORG }).contacts.create({ email: 'a@b.co' });
    expect(m.calls).toHaveLength(2);
    expect(m.calls[0]?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(m.calls[1]?.headers['idempotency-key']).toBe(m.calls[0]?.headers['idempotency-key']);
  });

  test('a repeat while the first try still runs waits and asks again', async () => {
    const m = mockFetch(
      () => json({ error: 'request_in_progress' }, 409, { 'retry-after': '0' }),
      () => json({ contact: { id: 'c1' } }, 201),
    );
    await client(m.fetch, { orgId: ORG }).contacts.create({ email: 'a@b.co' });
    expect(m.calls).toHaveLength(2);
  });

  test('sends the SDK version outside browsers', async () => {
    const m = mockFetch(() => json({ links: [] }));
    await client(m.fetch, { orgId: ORG }).links.list();
    expect(m.calls[0]?.headers['x-zixip-sdk']).toBe(`js/${VERSION}`);
  });

  test('retries a POST that carries an idempotency key, with the same key', async () => {
    const m = mockFetch(
      () => json({ error: 'internal' }, 503, { 'retry-after': '0' }),
      () =>
        json(
          {
            link: {
              id: 'l1',
              name: 'Menu',
              code: 'AB12',
              target: { type: 'url', url: 'https://x.co' },
            },
          },
          201,
        ),
    );
    await client(m.fetch, { orgId: ORG }).links.create({
      name: 'Menu',
      target: { type: 'url', url: 'https://x.co' },
    });
    expect(m.calls).toHaveLength(2);
    const key = m.calls[0]?.headers['idempotency-key'];
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(m.calls[1]?.headers['idempotency-key']).toBe(key);
  });

  test('uses the caller’s idempotency key', async () => {
    const m = mockFetch(() => json({ contact: { id: 'c1' } }, 201));
    const key = '0193a5b4-0000-7000-8000-00000000abcd';
    await client(m.fetch, { orgId: ORG }).contacts.create(
      { email: 'a@b.co' },
      { idempotencyKey: key },
    );
    expect(m.calls[0]?.headers['idempotency-key']).toBe(key);
  });

  test('retries network errors for GET, not for POST', async () => {
    let n = 0;
    const flaky = async () => {
      n++;
      if (n === 1) throw new TypeError('fetch failed');
      return json({ links: [] });
    };
    const zixip = new Zixip({ apiKey: KEY, orgId: ORG, fetch: flaky });
    expect(await zixip.links.list()).toEqual([]);
    expect(n).toBe(2);

    const down = async () => {
      throw new TypeError('fetch failed');
    };
    const post = new Zixip({ apiKey: KEY, orgId: ORG, fetch: down });
    const error = await post.contacts.create({ email: 'a@b.co' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiConnectionError);
    expect((error as ApiConnectionError).code).toBe('connection_error');
  });
});

describe('timeouts and cancellation', () => {
  const hang = (_input: string, init: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    });

  test('a slow request becomes a TimeoutError', async () => {
    const zixip = new Zixip({ apiKey: KEY, orgId: ORG, fetch: hang, timeoutMs: 20, maxRetries: 0 });
    const error = await zixip.links.list().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TimeoutError);
    expect(error).toBeInstanceOf(ApiConnectionError);
    expect((error as TimeoutError).code).toBe('timeout');
  });

  test('a per-call timeout overrides the client’s', async () => {
    const zixip = new Zixip({ apiKey: KEY, orgId: ORG, fetch: hang, maxRetries: 0 });
    const error = await zixip.links.list({ timeoutMs: 10 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TimeoutError);
  });

  test('aborting rejects with the signal’s reason and never retries', async () => {
    let calls = 0;
    const counting = (input: string, init: RequestInit) => {
      calls++;
      return hang(input, init);
    };
    const zixip = new Zixip({ apiKey: KEY, orgId: ORG, fetch: counting });
    const controller = new AbortController();
    const pending = zixip.links.list({ signal: controller.signal }).catch((e: unknown) => e);
    await new Promise((resolve) => setTimeout(resolve, 5));
    controller.abort(new Error('stop'));
    expect(((await pending) as Error).message).toBe('stop');
    expect(calls).toBe(1);
  });
});

describe('pagination', () => {
  const contact = (id: string) => ({ id });
  const pages = [
    {
      contacts: [contact('1'), contact('2')],
      next: 'cur-2',
      total: 5,
      enabled: true,
      canWrite: true,
      canExport: true,
    },
    {
      contacts: [contact('3'), contact('4')],
      next: 'cur-3',
      total: 5,
      enabled: true,
      canWrite: true,
      canExport: true,
    },
    {
      contacts: [contact('5')],
      next: null,
      total: 5,
      enabled: true,
      canWrite: true,
      canExport: true,
    },
  ];
  const byCursor: Responder = (call) => {
    const cursor = new URL(call.url).searchParams.get('cursor');
    return json(cursor === 'cur-3' ? pages[2] : cursor === 'cur-2' ? pages[1] : pages[0]);
  };

  test('await gives the first page', async () => {
    const m = mockFetch(byCursor);
    const page = await client(m.fetch, { orgId: ORG }).contacts.list({ stage: 'new' });
    expect(page.data.map((c) => c.id)).toEqual(['1', '2']);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBe('cur-2');
    expect(page.total).toBe(5);
  });

  test('for await walks every page through the cursor', async () => {
    const m = mockFetch(byCursor);
    const ids: string[] = [];
    for await (const c of client(m.fetch, { orgId: ORG }).contacts.list({ stage: 'new' }))
      ids.push(c.id);
    expect(ids).toEqual(['1', '2', '3', '4', '5']);
    const urls = m.calls.map((c) => new URL(c.url));
    expect(urls.map((u) => u.searchParams.get('cursor'))).toEqual([null, 'cur-2', 'cur-3']);
    expect(urls.every((u) => u.searchParams.get('stage') === 'new')).toBe(true);
  });

  test('toArray stops at the limit without fetching further pages', async () => {
    const m = mockFetch(byCursor);
    const items = await client(m.fetch, { orgId: ORG }).contacts.list().toArray({ limit: 3 });
    expect(items.map((c) => c.id)).toEqual(['1', '2', '3']);
    expect(m.calls).toHaveLength(2);
  });

  test('awaiting and iterating share the first page', async () => {
    const m = mockFetch(byCursor);
    const list = client(m.fetch, { orgId: ORG }).contacts.list();
    await list;
    const all = await list.toArray();
    expect(all).toHaveLength(5);
    expect(m.calls).toHaveLength(3);
  });

  test('page-number pagination (inventory tags)', async () => {
    const m = mockFetch((call) => {
      const page = Number(new URL(call.url).searchParams.get('page'));
      const tags = Array.from({ length: page < 2 ? 100 : 50 }, (_, i) => ({ seq: page * 100 + i }));
      return json({ tags, total: 250 });
    });
    const tags = await client(m.fetch, { orgId: ORG }).inventory.tags('b1').toArray();
    expect(tags).toHaveLength(250);
    expect(m.calls.map((c) => new URL(c.url).searchParams.get('page'))).toEqual(['0', '1', '2']);
  });

  test('scan events follow `next`', async () => {
    const m = mockFetch((call) => {
      const cursor = new URL(call.url).searchParams.get('cursor');
      return json({
        level: 'full',
        timezone: 'UTC',
        retentionDays: 30,
        from: '2026-11-01',
        to: '2026-12-01',
        events: [{ id: cursor ?? 'first' }],
        next: cursor ? null : '123_0193a5b4-0000-7000-8000-000000000009',
      });
    });
    const events = await client(m.fetch, { orgId: ORG })
      .analytics.events({ days: 30, limit: 1 })
      .toArray();
    expect(events.map((e) => e.id)).toEqual(['first', '123_0193a5b4-0000-7000-8000-000000000009']);
  });

  test('links follow `next`: listPaged a page at a time, list every page', async () => {
    const m = mockFetch((call) => {
      const cursor = new URL(call.url).searchParams.get('cursor');
      return json({ links: [{ id: cursor ?? 'l1' }], next: cursor ? null : 'l2' });
    });
    const zixip = client(m.fetch, { orgId: ORG });
    const first = await zixip.links.listPaged({ limit: 1 });
    expect(first).toMatchObject({ data: [{ id: 'l1' }], nextCursor: 'l2', hasMore: true });
    expect(new URL(m.calls[0]!.url).searchParams.get('limit')).toBe('1');
    expect((await zixip.links.list()).map((l) => l.id)).toEqual(['l1', 'l2']);
    expect(m.calls).toHaveLength(3);
  });
});

describe('lead capture (publishable keys)', () => {
  const PUB = `zx_pub_abcd1234_${'y'.repeat(43)}`;

  test('posts to /capture with the key, without an org lookup', async () => {
    const m = mockFetch(() => json({ capture: { accepted: true } }, 201));
    const zixip = new Zixip({ apiKey: PUB, fetch: m.fetch });
    const result = await zixip.leads.capture({
      email: 'ana@example.com',
      fields: { Budget: '$5k' },
    });
    expect(result).toEqual({ accepted: true });
    expect(m.calls).toHaveLength(1);
    expect(m.calls[0]).toMatchObject({
      url: 'https://app.zixip.com/api/capture',
      method: 'POST',
      headers: { authorization: `Bearer ${PUB}` },
    });
    expect(JSON.parse(m.calls[0]!.body!)).toEqual({
      email: 'ana@example.com',
      fields: { Budget: '$5k' },
    });
  });

  test('a ut_pub_ key goes to Untura; refusals come back typed', async () => {
    const m = mockFetch(() => json({ error: 'origin_not_allowed' }, 403));
    const zixip = new Zixip({ apiKey: `ut_pub_abcd1234_${'z'.repeat(43)}`, fetch: m.fetch });
    const error = await zixip.leads.capture({ email: 'a@b.co' }).catch((e: unknown) => e);
    expect(m.calls[0]!.url).toBe('https://partners.untura.co/api/capture');
    expect(error).toBeInstanceOf(PermissionError);
    expect(error).toMatchObject({ code: 'origin_not_allowed' });
  });
});

describe('plan, usage and QR files', () => {
  test('usage() reads the workspace plan and limits', async () => {
    const m = mockFetch(() =>
      json({
        plan: { code: 'business', name: 'Business' },
        usage: {
          active_customers_this_month: {
            used: 20,
            limit: 5_000,
            remaining: 4_980,
            resets_on: '2027-01-01',
          },
        },
        add_ons: [
          { name: 'customerAccounts', adds: 10_000, usd_per_month: 5, units: 0, buy_url: null },
        ],
      }),
    );
    const usage = await client(m.fetch, { orgId: ORG }).usage();
    expect(usage.plan.name).toBe('Business');
    expect(usage.usage.active_customers_this_month.remaining).toBe(4_980);
    expect(usage.add_ons.find((item) => item.name === 'customerAccounts')?.adds).toBe(10_000);
    expect(m.calls[0]!.url).toBe(`https://app.zixip.com/api/orgs/${ORG}/usage`);
  });

  test('the link SVG uses the dashboard defaults and respects saved shapes and overrides', async () => {
    const { DEFAULT_LINK_QR, qrSvg } = await import('./qr.ts');
    const link = {
      id: 'l1',
      qr: true,
      entryPoints: [{ kind: 'code', key: 'AB12CD', host: 'zixip.to', status: 'active' }],
    };
    const saved = {
      ...DEFAULT_LINK_QR,
      fg: '#01493A',
      modules: 'dots',
      finders: 'rounded',
    } as const;
    const m = mockFetch(
      () => json({ link: { ...link, qrDesign: null } }),
      () => json({ link: { ...link, qrDesign: saved } }),
    );
    const links = client(m.fetch, { orgId: ORG }).links;
    const payload = 'HTTPS://ZIXIP.TO/Q/AB12CD';
    expect(await links.qrSvg('l1')).toEqual(
      qrSvg(payload, { modules: 'rounded', finders: 'square' }),
    );
    expect(await links.qrSvg('l1', { size: 640 })).toEqual(
      qrSvg(payload, { modules: 'dots', finders: 'rounded', color: saved.fg, size: 640 }),
    );
  });

  test('qrPngUrl is the public PNG address; qrPng downloads the bytes', async () => {
    const link = {
      id: 'l1',
      qr: true,
      entryPoints: [{ kind: 'code', key: 'ab12cd', host: 'zixip.to', status: 'active' }],
    };
    const m = mockFetch(
      () => json({ link }),
      () =>
        new Response(new Uint8Array([137, 80, 78, 71]), {
          headers: { 'content-type': 'image/png' },
        }),
    );
    const zixip = client(m.fetch, { orgId: ORG });
    expect(zixip.links.qrPngUrl('ab12cd')).toBe('https://app.zixip.com/api/qr/AB12CD.png');
    const png = await zixip.links.qrPng('l1');
    expect([...png]).toEqual([137, 80, 78, 71]);
    expect(m.calls[1]!.url).toBe('https://app.zixip.com/api/qr/AB12CD.png');
  });
});

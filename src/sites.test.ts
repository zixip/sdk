import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { encode } from 'uqr';
import { forMemberSite } from './member.ts';
import { confirmationOf } from './site-confirm.ts';
import { BASE_URLS } from './base.ts';
import { PermissionError, ValidationError, Zixip, ZixipError, qrSvg, sitePath } from './index.ts';

/** What a call rejected with (bun's `rejects.toMatchObject` isn't typed as a promise). */
async function rejection(call: () => unknown): Promise<unknown> {
  try {
    await call();
  } catch (error) {
    return error;
  }
  throw new Error('It resolved');
}

const ORG = '0193a5b4-0000-7000-8000-000000000001';
const SITE = '0193a5b4-0000-7000-8000-0000000000aa';
const KEY = `zx_live_abcd1234_${'x'.repeat(43)}`;

interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  json: unknown;
  bytes: Uint8Array | null;
}

type Route = (call: Call) => unknown;

const sha = (text: string | Uint8Array) => createHash('sha256').update(text).digest('hex');

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** A fetch double answering `METHOD /path` (below `/orgs/{org}`) from `routes`. */
function api(routes: Record<string, Route>) {
  const calls: Call[] = [];
  const fetch = async (input: string, init: RequestInit): Promise<Response> => {
    const url = new URL(input);
    const path = url.pathname.slice('/api'.length).replace(`/orgs/${ORG}`, '');
    const body = init.body;
    const call: Call = {
      method: init.method ?? 'GET',
      path,
      query: url.searchParams,
      headers: new Headers(init.headers),
      json: typeof body === 'string' ? JSON.parse(body) : undefined,
      bytes: body instanceof Uint8Array ? body : null,
    };
    calls.push(call);
    const key = Object.keys(routes).find((k) => {
      const [method, pattern] = k.split(' ') as [string, string];
      return method === call.method && new RegExp(`^${pattern}$`).test(path);
    });
    if (!key) return json({ error: 'not_found', message: `${call.method} ${path}` }, 404);
    const out = await routes[key]!(call);
    return out instanceof Response ? out : json(out);
  };
  const zixip = new Zixip({ apiKey: KEY, orgId: ORG, fetch, maxRetries: 0 });
  return {
    zixip,
    calls,
    of: (method: string, re: RegExp) => calls.filter((c) => c.method === method && re.test(c.path)),
  };
}

const siteView = (over: Record<string, unknown> = {}) => ({
  id: SITE,
  name: 'Café Luna',
  slug: 'cafeluna',
  url: 'https://cafeluna.zixip.app',
  status: 'active',
  spa: false,
  state: 'live',
  published: null,
  domains: [],
  views30d: 0,
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
  versions: [],
  files: [],
  ...over,
});

const deployed = (files: number) => ({
  deploy: {
    id: SITE,
    versionId: 'v1',
    versionNo: 2,
    files,
    bytes: 10,
    safety: 'pending',
    reasons: [],
  },
  site: siteView(),
});

const INDEX = '<!doctype html><h1>Hola</h1>';
const CSS = 'h1{color:teal}';
const LOGO = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);

describe('sites.deploy', () => {
  test('uploads only the hashes the workspace lacks, then deploys the manifest', async () => {
    const m = api({
      'POST /site-files/check': (c) => ({
        missing: (c.json as { hashes: string[] }).hashes.filter((h) => h !== sha(CSS)),
      }),
      'PUT /site-files/[0-9a-f]{64}': (c) => ({
        file: { sha256: c.path.split('/').pop(), bytes: c.bytes?.byteLength },
      }),
      'POST /sites/[^/]+/deploy': () => deployed(4),
    });
    const uploads: string[] = [];
    const result = await m.zixip.sites.deploy(
      SITE,
      {
        'index.html': INDEX,
        './styles.css': CSS,
        'img/logo.png': LOGO,
        'copy.html': INDEX,
      },
      { note: 'First', spa: true, onUpload: (f) => uploads.push(f.path) },
    );

    // Each distinct content once: index.html and copy.html share a hash.
    const [check] = m.of('POST', /check$/);
    expect([...(check!.json as { hashes: string[] }).hashes].sort()).toEqual(
      [sha(INDEX), sha(CSS), sha(LOGO)].sort(),
    );
    const puts = m.of('PUT', /site-files/);
    expect(puts.map((c) => c.path.split('/').pop() ?? '').sort()).toEqual(
      [sha(INDEX), sha(LOGO)].sort(),
    );
    const logoPut = puts.find((c) => c.path.endsWith(sha(LOGO)))!;
    expect(logoPut.query.get('path')).toBe('img/logo.png');
    expect(logoPut.query.get('site')).toBe(SITE);
    expect(logoPut.headers.get('content-type')).toBe('application/octet-stream');
    expect([...(logoPut.bytes ?? [])]).toEqual([...LOGO]);
    expect([...uploads].sort()).toEqual(['img/logo.png', 'index.html']);

    const [deploy] = m.of('POST', /deploy$/);
    expect(deploy?.path).toBe(`/sites/${SITE}/deploy`);
    expect(deploy?.json).toEqual({
      files: [
        { path: 'index.html', sha256: sha(INDEX) },
        { path: 'styles.css', sha256: sha(CSS) },
        { path: 'img/logo.png', sha256: sha(LOGO) },
        { path: 'copy.html', sha256: sha(INDEX) },
      ],
      spa: true,
      note: 'First',
    });
    expect(result.uploaded).toBe(2);
    expect(result.deploy.versionNo).toBe(2);
    expect(result.site.url).toBe('https://cafeluna.zixip.app');
  });

  test('takes a list of files and Blobs; uploads at most 4 at a time', async () => {
    let inFlight = 0;
    let peak = 0;
    const m = api({
      'POST /site-files/check': (c) => ({ missing: (c.json as { hashes: string[] }).hashes }),
      'PUT /site-files/[0-9a-f]{64}': async () => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight--;
        return json({ file: {} }, 201);
      },
      'POST /sites/[^/]+/deploy': () => deployed(10),
    });
    const files = [
      { path: 'index.html', content: new Blob([INDEX]) },
      ...Array.from({ length: 9 }, (_, i) => ({ path: `p${i}.js`, content: `let x=${i}` })),
    ];
    const result = await m.zixip.sites.deploy(SITE, files);
    expect(result.uploaded).toBe(10);
    expect(peak).toBe(4);
  });

  test('uploads what the deploy still finds missing and tries once more', async () => {
    let deploys = 0;
    const m = api({
      'POST /site-files/check': () => ({ missing: [] }),
      'PUT /site-files/[0-9a-f]{64}': () => json({ file: {} }, 201),
      'POST /sites/[^/]+/deploy': () =>
        ++deploys === 1
          ? json(
              {
                error: 'invalid_input',
                message: 'Some files can’t be deployed',
                details: { missing: [sha(INDEX)] },
              },
              400,
            )
          : deployed(1),
    });
    const result = await m.zixip.sites.deploy(SITE, { 'index.html': INDEX });
    expect(deploys).toBe(2);
    expect(m.of('PUT', /site-files/).map((c) => c.query.get('path'))).toEqual(['index.html']);
    expect(result.uploaded).toBe(1);
  });

  test('refuses what the API would before sending anything', async () => {
    const m = api({});
    const cases: [Parameters<typeof m.zixip.sites.deploy>[1], RegExp][] = [
      [{ 'about.html': 'x' }, /index\.html/],
      [{ 'index.html': 'x', 'app.wasm': 'x' }, /app\.wasm/],
      [{ 'index.html': 'x', '../secret.html': 'x' }, /secret/],
      [{ 'index.html': 'x', '.env.js': 'x' }, /\.env/],
      [{ 'index.html': 'x', 'big.png': new Uint8Array(5 * 1024 * 1024 + 1) }, /5 MB/],
      [Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`f${i}.html`, 'x'])), /200/],
      [
        [
          { path: 'index.html', content: 'a' },
          { path: './index.html', content: 'b' },
        ],
        /Duplicate/,
      ],
    ];
    for (const [files, message] of cases) {
      const error = await m.zixip.sites.deploy(SITE, files).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as Error).message).toMatch(message);
    }
    expect(m.calls).toHaveLength(0);
  });

  test('secret credentials never leave the machine or appear in diagnostic output', async () => {
    const m = api({});
    for (const token of [
      KEY,
      'ut_ort_' + 'a'.repeat(43),
      'whsec_' + 'b'.repeat(32),
      '-----BEGIN PRIVATE KEY-----',
    ]) {
      const error = await m.zixip.sites
        .publish({
          name: 'Example',
          files: { 'index.html': INDEX, 'config.json': JSON.stringify({ token }) },
        })
        .catch((e: unknown) => e);
      expect(error).toMatchObject({
        code: 'invalid_input',
        details: { reason: 'site_secret', path: 'config.json' },
      });
      expect(String(error) + JSON.stringify(error)).not.toContain(token);
    }
    expect(m.calls).toHaveLength(0);
  });

  test('site paths follow the API rules', () => {
    expect(sitePath('./assets/app.js')).toBe('assets/app.js');
    expect(sitePath('/index.html')).toBe('index.html');
    expect(sitePath('a b.html')).toBeNull();
    expect(sitePath('notes.md')).toBeNull();
    expect(sitePath('x/.hidden/a.css')).toBeNull();
  });
});

describe('sites.publish', () => {
  const routes = (sites: unknown[], extra: Record<string, Route> = {}) => ({
    'GET /sites': () => ({
      sites,
      max: 3,
      storage: { usedBytes: 0, maxBytes: 1 },
      canWrite: true,
    }),
    'POST /site-files/check': () => ({ missing: [] }),
    'POST /sites/[^/]+/deploy': () => deployed(1),
    ...extra,
  });

  test('sites.start publishes a private, read-only tool by default and only grants editing when requested', async () => {
    for (const editable of [false, true]) {
      const m = api(
        routes([], {
          'POST /sites': () =>
            json({ site: siteView({ state: 'empty', visibility: 'private' }) }, 201),
        }),
      );
      await m.zixip.sites.start({
        kind: 'tool',
        name: 'Café Luna',
        lang: 'es',
        ...(editable && { editable }),
      });
      expect(m.of('POST', /^\/sites$/)[0]?.json).toMatchObject({
        name: 'Café Luna',
        visibility: 'private',
      });
      expect(m.of('POST', /deploy$/)[0]?.json).toMatchObject({
        access: editable ? ['lead:read', 'lead:write'] : ['lead:read'],
        visibility: 'private',
      });
    }
  });

  test('a starter cannot overwrite an existing site or publish a tool without permission', async () => {
    const m = api(routes([siteView()]));
    await expect(m.zixip.sites.start({ name: 'Café Luna', kind: 'tool' })).rejects.toThrow(
      'already exists',
    );
    await expect(
      m.zixip.sites.start({ name: 'New', slug: 'CafeLuna', kind: 'site' }),
    ).rejects.toThrow('already exists');
    await expect(
      m.zixip.sites.start({ name: 'New', kind: 'site', editable: true }),
    ).rejects.toThrow('private tool');
    expect(m.calls.map((c) => c.method)).toEqual(['GET', 'GET']);
    for (const declarableAccess of [null, [], ['lead:read']]) {
      const denied = api({ 'GET /sites': () => ({ sites: [], canWrite: true, declarableAccess }) });
      await expect(
        denied.zixip.sites.start({ name: 'Team', kind: 'tool', editable: true }),
      ).rejects.toMatchObject({ code: declarableAccess ? 'forbidden' : 'entitlement_required' });
      expect(denied.calls.map((c) => c.method)).toEqual(['GET']);
    }
  });

  test('deploys to the site with that slug', async () => {
    const m = api(routes([siteView({ id: 'other', slug: 'other' }), siteView()]));
    const result = await m.zixip.sites.publish({
      name: 'Anything',
      slug: 'CafeLuna',
      files: { 'index.html': INDEX },
    });
    expect(m.of('POST', /^\/sites$/)).toHaveLength(0);
    expect(m.of('POST', /deploy$/)[0]?.path).toBe(`/sites/${SITE}/deploy`);
    expect(result).toMatchObject({ url: 'https://cafeluna.zixip.app', created: false });
  });

  test('a new public version never opens the old private files first', async () => {
    const previous = siteView({ visibility: 'private' });
    const m = api(routes([previous]));
    await m.zixip.sites.publish({
      name: 'Café Luna',
      visibility: 'public',
      files: { 'index.html': INDEX },
    });
    expect(m.of('PATCH', /sites/)).toHaveLength(0);
    expect(m.of('POST', /deploy$/)[0]?.json).toMatchObject({
      visibility: 'public',
      expectedUpdatedAt: previous.updatedAt,
    });
  });

  test('creates the site when the slug is new, then deploys to it', async () => {
    const m = api(
      routes([siteView({ id: 'other', slug: 'other' })], {
        'POST /sites': () => json({ site: siteView({ state: 'empty' }) }, 201),
      }),
    );
    const result = await m.zixip.sites.publish({
      name: 'Café Luna',
      slug: 'cafeluna',
      spa: true,
      files: { 'index.html': INDEX },
    });
    expect(m.of('POST', /^\/sites$/)[0]?.json).toEqual({
      name: 'Café Luna',
      slug: 'cafeluna',
      spa: true,
    });
    expect(m.of('POST', /deploy$/)[0]?.json).toMatchObject({ spa: true });
    expect(result.created).toBe(true);
    expect(result.url).toBe('https://cafeluna.zixip.app');
  });

  test('without a slug, finds the site by name; restores an archived one', async () => {
    const m = api(
      routes([siteView({ status: 'archived', state: 'archived' })], {
        'PUT /sites/[^/]+/status': () => ({ site: siteView() }),
      }),
    );
    await m.zixip.sites.publish({ name: 'Café Luna', files: { 'index.html': INDEX } });
    expect(m.of('PUT', /status$/)[0]?.json).toEqual({ status: 'active' });
    expect(m.of('POST', /deploy$/)).toHaveLength(1);
  });

  test('unsupported tool permissions fail before looking up or uploading files', async () => {
    const m = api({});
    for (const access of [['lead:read', 'apikey:manage'], ['lead:export'], ['page:write']]) {
      const error = await rejection(() =>
        m.zixip.sites.publish({
          name: 'Team',
          visibility: 'private',
          files: { 'index.html': INDEX },
          access,
        }),
      );
      expect(error).toMatchObject({ code: 'invalid_input', details: { reason: 'site_access' } });
    }
    expect(m.calls).toHaveLength(0);
  });

  test('checks the files before creating anything', async () => {
    const m = api(routes([]));
    const error = await m.zixip.sites
      .publish({ name: 'X', slug: 'xyz', files: { 'readme.md': '#' } })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect(m.calls).toHaveLength(0);
  });
});

describe('other site routes and domains', () => {
  test('get, update, archive, delete, rollback, stats and domain use hit the right routes', async () => {
    const m = api({
      'GET /sites/[^/]+': () => ({ site: siteView() }),
      'PATCH /sites/[^/]+': () => ({ site: siteView() }),
      'PUT /sites/[^/]+/status': () => ({ site: siteView({ status: 'archived' }) }),
      'DELETE /sites/[^/]+': () => ({ site: { id: SITE, deleted: true } }),
      'POST /sites/[^/]+/versions/\\d+/publish': () => ({ site: siteView() }),
      'GET /sites/[^/]+/stats': () => ({ stats: { days: 7, views: 3 } }),
      'PUT /domains/[^/]+/use': (c) => ({ id: 'd1', ...(c.json as object) }),
    });
    await m.zixip.sites.get(SITE);
    await m.zixip.sites.update(SITE, { spa: true });
    await m.zixip.sites.archive(SITE);
    expect(await m.zixip.sites.delete(SITE)).toEqual({ id: SITE, deleted: true });
    await m.zixip.sites.publishVersion(SITE, 3);
    expect(await m.zixip.sites.stats(SITE, { days: 7 })).toMatchObject({ views: 3 });
    expect(await m.zixip.domains.setUse('d1', { use: 'site', siteId: SITE })).toEqual({
      id: 'd1',
      use: 'site',
      siteId: SITE,
    } as never);
    expect(m.calls.map((c) => `${c.method} ${c.path}${c.query.size ? `?${c.query}` : ''}`)).toEqual(
      [
        `GET /sites/${SITE}`,
        `PATCH /sites/${SITE}`,
        `PUT /sites/${SITE}/status`,
        `DELETE /sites/${SITE}`,
        `POST /sites/${SITE}/versions/3/publish`,
        `GET /sites/${SITE}/stats?days=7`,
        'PUT /domains/d1/use',
      ],
    );
    expect(m.calls[1]?.json).toEqual({ spa: true });
    expect(m.calls[2]?.json).toEqual({ status: 'archived' });
  });
});

describe('Zixip.forSite', () => {
  const fakeDocument = (meta: Record<string, string>) => ({
    querySelector: (selector: string) => {
      const name = /meta\[name="([^"]+)"\]/.exec(selector)?.[1] ?? '';
      return name in meta ? { getAttribute: () => meta[name] ?? null } : null;
    },
  });

  test('reads the site and API from the meta tags; sends no key', async () => {
    const doc = fakeDocument({ 'zixip-site': SITE, 'zixip-api': 'https://app.zixip.com/api/' });
    expect(Zixip.siteMeta(doc)).toEqual({
      siteId: SITE,
      apiUrl: 'https://app.zixip.com/api',
      access: [],
      version: '',
    });
    const calls: { url: string; headers: Headers }[] = [];
    const zixip = Zixip.forSite({
      document: doc,
      fetch: async (url, init) => {
        calls.push({ url, headers: new Headers(init.headers) });
        return json({ capture: { accepted: true } }, 201);
      },
    });
    expect(zixip.baseUrl).toBe('https://app.zixip.com/api');
    await zixip.leads.capture({ email: 'ana@example.com' });
    expect(calls[0]?.url).toBe('https://app.zixip.com/api/capture');
    expect(calls[0]?.headers.has('authorization')).toBe(false);
  });

  test('uses the global document; throws off a hosted site', () => {
    const g = globalThis as { document?: unknown };
    const before = g.document;
    try {
      g.document = fakeDocument({ 'zixip-site': SITE, 'zixip-api': 'http://localhost:3000/api' });
      expect(Zixip.forSite().baseUrl).toBe('http://localhost:3000/api');
      g.document = fakeDocument({ 'zixip-site': SITE });
      expect(Zixip.siteMeta()).toBeNull();
      expect(() => Zixip.forSite()).toThrow(ZixipError);
    } finally {
      g.document = before;
    }
  });
});

describe('Zixip.forSite as the member (ADR-0027)', () => {
  const MEMBER_ORG = '0190a7c4-0000-7000-8000-000000000001';
  const TASK = '0190a7c4-0000-7000-8000-0000000000aa';
  const PAGE_VERSION = '0190e4a0-0000-7000-8000-0000000000ff';
  const memberDocument = (access: string) => ({
    querySelector: (selector: string) => {
      const name = /meta\[name="([^"]+)"\]/.exec(selector)?.[1] ?? '';
      const meta: Record<string, string> = {
        'zixip-site': SITE,
        'zixip-api': 'https://acme.zixip.app/_zixip',
        'zixip-access': access,
        'zixip-version': PAGE_VERSION,
      };
      return name in meta ? { getAttribute: () => meta[name] ?? null } : null;
    },
  });
  const me = {
    name: 'Ana',
    role: 'sales',
    orgId: MEMBER_ORG,
    workspace: 'Acme',
    can: ['lead:read'],
  };

  function client(access = 'lead:read', answer?: (url: string) => Response) {
    const calls: { url: string; init: RequestInit; headers: Headers }[] = [];
    const zixip = Zixip.forSite({
      document: memberDocument(access),
      maxRetries: 0,
      fetch: async (url, init) => {
        calls.push({ url, init, headers: new Headers(init.headers) });
        if (answer) return answer(url);
        if (url.endsWith('/me')) return json({ me });
        return json({ contacts: [], next: null });
      },
    });
    return { zixip, calls };
  }

  test('the small member entry requires a private site and shares member authorization', async () => {
    expect(() => forMemberSite()).toThrow(PermissionError);
    expect(() => forMemberSite({ document: memberDocument('') })).toThrow(PermissionError);
    const calls: string[] = [];
    const tool = forMemberSite({
      document: memberDocument('lead:read'),
      fetch: async (url, init) => {
        calls.push(url);
        expect(new Headers(init.headers).has('authorization')).toBe(false);
        return url.endsWith('/me') ? json({ me }) : json({ contacts: [], next: null });
      },
    });
    expect((await tool.me()).orgId).toBe(MEMBER_ORG);
    expect((await tool.contacts.list()).data).toEqual([]);
    expect(await rejection(() => tool.pages.list())).toMatchObject({ code: 'not_declared' });
    expect(calls).toHaveLength(2);
  });

  test('neither constructor options nor request headers can replace a hosted identity', async () => {
    const options = { document: memberDocument('lead:read'), apiKey: KEY };
    expect(() => Zixip.forSite(options)).toThrow(TypeError);
    expect(() => new Zixip({ apiKey: KEY, siteAccess: ['lead:read'] })).toThrow(TypeError);
    const { zixip, calls } = client();
    for (const header of ['authorization', 'X-Zixip-VERSION', 'Cookie']) {
      const headers = { [header]: 'test' };
      expect(() => Zixip.forSite({ document: options.document, headers })).toThrow(TypeError);
      expect(await rejection(() => zixip.me({ headers }))).toBeInstanceOf(TypeError);
    }
    expect(calls).toHaveLength(0);
  });

  test('reads the declared access; me() names the org; calls go through the site with the SDK header', async () => {
    expect(Zixip.siteMeta(memberDocument('lead:read bogus lead:write'))?.access).toEqual([
      'lead:read',
      'lead:write',
    ]);
    const { zixip, calls } = client();
    expect(Reflect.get(zixip, Symbol.for('zixip.siteMember'))).toBe(true);
    expect(Reflect.get(new Zixip({ apiKey: KEY }), Symbol.for('zixip.siteMember'))).toBe(false);
    expect(await zixip.me()).toEqual(me);
    await zixip.contacts.list({ sort: 'name' });
    expect(calls.map((c) => c.url)).toEqual([
      'https://acme.zixip.app/_zixip/me',
      `https://acme.zixip.app/_zixip/orgs/${MEMBER_ORG}/contacts?sort=name`,
    ]);
    for (const call of calls) {
      expect(call.headers.get('x-zixip-sdk')).toBe('1');
      // The page's version: the edge answers only the live version's pages.
      expect(call.headers.get('x-zixip-version')).toBe(PAGE_VERSION);
      expect(call.headers.has('authorization')).toBe(false);
      expect(call.init.credentials).toBe('same-origin');
    }
  });

  test('a page another window opened (and still holds) makes no member calls', async () => {
    const { zixip, calls } = client();
    const g = globalThis as { opener?: unknown };
    g.opener = {};
    try {
      const refused = await zixip.me().catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(PermissionError);
      expect((refused as PermissionError).code).toBe('opened_by_another_page');
      expect(calls).toHaveLength(0);
    } finally {
      delete g.opener;
    }
    expect(await zixip.me()).toEqual(me);
  });

  test('the org id comes from me() on the first org call', async () => {
    const { zixip, calls } = client();
    await zixip.contacts.list();
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual([
      '/_zixip/me',
      `/_zixip/orgs/${MEMBER_ORG}/contacts`,
    ]);
  });

  test('member link lists request a bounded page and keep a smaller explicit limit', async () => {
    const { zixip, calls } = client('link:read', (url) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith('/me')) return json({ me });
      const next = searchParams.has('cursor');
      return json({ links: [{ name: next ? 'Two' : 'One' }], next: next ? null : 'next' });
    });
    expect((await zixip.links.list()).map((l) => l.name)).toEqual(['One', 'Two']);
    await zixip.links.listPaged({ limit: 10 });
    expect(calls.slice(1).map((c) => new URL(c.url).searchParams.get('limit'))).toEqual([
      '200',
      '200',
      '10',
    ]);
  });

  test('refuses what the site did not declare or sites can never do, before sending', async () => {
    const { zixip, calls } = client('lead:write');
    expect(await rejection(() => zixip.contacts.list())).toMatchObject({
      code: 'not_declared',
    });
    expect(await rejection(() => zixip.whoami())).toMatchObject({ code: 'not_available_on_sites' });
    expect(await rejection(() => zixip.links.list())).toMatchObject({
      code: 'not_declared',
    });
    expect(await rejection(() => zixip.webhooks.list())).toMatchObject({
      code: 'not_available_on_sites',
    });
    // Only the me() lookup for the org id went out.
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(['/_zixip/me']);
  });

  test('writes need a user gesture first, then carry an Idempotency-Key', async () => {
    const { zixip, calls } = client('lead:read lead:write', (url) =>
      url.endsWith('/me') ? json({ me }) : json({ task: { id: TASK }, followUp: null }),
    );
    const nav = globalThis as { navigator?: unknown };
    const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    try {
      Object.defineProperty(globalThis, 'navigator', {
        value: { userActivation: { hasBeenActive: false } },
        configurable: true,
      });
      expect(await rejection(() => zixip.tasks.complete(TASK))).toMatchObject({
        code: 'user_gesture_required',
      });
      expect(calls.filter((c) => c.init.method !== 'GET')).toEqual([]);
      Object.defineProperty(globalThis, 'navigator', {
        value: { userActivation: { hasBeenActive: true } },
        configurable: true,
      });
      // After a click the write goes out, with a key that makes a retry safe.
      await zixip.tasks.complete(TASK);
      // Not a UUID: never one of the allowlisted routes (`/tasks/export.csv` isn't a task).
      expect(await rejection(() => zixip.tasks.complete('export.csv'))).toMatchObject({
        code: 'not_available_on_sites',
      });
    } finally {
      if (before) Object.defineProperty(globalThis, 'navigator', before);
      else delete nav.navigator;
    }
    const writes = calls.filter((c) => c.init.method !== 'GET');
    expect(writes.map((c) => new URL(c.url).pathname)).toEqual([
      `/_zixip/orgs/${MEMBER_ORG}/tasks/${TASK}/complete`,
    ]);
    expect(writes[0]!.headers.get('idempotency-key')).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('a confirmation is tied to the dashboard, workspace, action and environment', () => {
    const host = 'https://tools.zixip.app/_zixip';
    const local = 'http://tools.sites.localhost:8789/_zixip';
    const id = 'mail-action';
    const path = `/site-confirm?org=${MEMBER_ORG}&id=${id}`;
    const good = {
      confirmationId: id,
      confirmUrl: 'https://app.zixip.com' + path,
      kind: 'send_email',
    };
    const dev = { ...good, confirmUrl: 'http://localhost:5173' + path };
    expect(confirmationOf(good, MEMBER_ORG, host, BASE_URLS.zixip)).toEqual(good);
    expect(confirmationOf(dev, MEMBER_ORG, local, BASE_URLS.zixip)).toEqual(dev);
    expect(confirmationOf(good, ORG, host, BASE_URLS.zixip)).toBeNull();
    for (const details of [
      dev,
      { ...good, confirmationId: 'another' },
      { ...good, confirmUrl: 'https://example.org' + path },
      { ...good, confirmUrl: good.confirmUrl + '&id=another' },
    ])
      expect(confirmationOf(details, MEMBER_ORG, host, BASE_URLS.zixip)).toBeNull();
  });

  test('past the write budget: opens Zixip to confirm, waits, then sends the same write again', async () => {
    const confirmUrl = `https://app.zixip.com/site-confirm?org=${MEMBER_ORG}&id=c1`;
    const statuses = ['pending', 'approved'];
    let writes = 0;
    const { zixip, calls } = client('lead:read lead:write', (url) => {
      if (url.endsWith('/me')) return json({ me });
      if (url.endsWith('/status')) {
        return json({ confirmation: { status: statuses.shift(), kind: 'budget' } });
      }
      return ++writes === 1
        ? json(
            {
              error: 'confirmation_required',
              details: { kind: 'budget', confirmationId: 'c1', confirmUrl, made: 25 },
            },
            409,
          )
        : json({ task: { id: TASK }, followUp: null });
    });
    const g = globalThis as Record<string, unknown>;
    const saved = {
      navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
      open: g.open,
      dispatchEvent: g.dispatchEvent,
      setTimeout: globalThis.setTimeout,
    };
    const opened: string[] = [];
    const events: unknown[] = [];
    Object.defineProperty(globalThis, 'navigator', {
      value: { userActivation: { hasBeenActive: true } },
      configurable: true,
    });
    g.open = (url: string) => void opened.push(url);
    g.dispatchEvent = (event: CustomEvent) => void events.push([event.type, event.detail]);
    // Polls without waiting two seconds a time.
    g.setTimeout = (fn: () => void) => saved.setTimeout(fn, 0);
    try {
      expect(await zixip.tasks.complete(TASK)).toMatchObject({ task: { id: TASK } });
    } finally {
      if (saved.navigator) Object.defineProperty(globalThis, 'navigator', saved.navigator);
      else delete g.navigator;
      g.open = saved.open;
      g.dispatchEvent = saved.dispatchEvent;
      g.setTimeout = saved.setTimeout;
    }
    expect(opened).toEqual([confirmUrl]);
    expect(events).toEqual([
      ['zixip:confirm', { confirmationId: 'c1', confirmUrl, kind: 'budget' }],
    ]);
    const paths = calls.map((c) => `${c.init.method} ${new URL(c.url).pathname}`);
    expect(paths).toEqual([
      'GET /_zixip/me',
      `POST /_zixip/orgs/${MEMBER_ORG}/tasks/${TASK}/complete`,
      `GET /_zixip/orgs/${MEMBER_ORG}/site-confirmations/c1/status`,
      `GET /_zixip/orgs/${MEMBER_ORG}/site-confirmations/c1/status`,
      `POST /_zixip/orgs/${MEMBER_ORG}/tasks/${TASK}/complete`,
    ]);
    // The same write, with the same key: it can never run twice.
    const keys = calls
      .filter((c) => c.init.method === 'POST')
      .map((c) => c.headers.get('idempotency-key'));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  test('consent_required and signin_required reload the page once', async () => {
    const g = globalThis as { location?: unknown; sessionStorage?: unknown };
    const saved = { location: g.location, sessionStorage: g.sessionStorage };
    let reloads = 0;
    const store = new Map<string, string>();
    g.location = { reload: () => reloads++ };
    g.sessionStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    };
    try {
      const { zixip } = client('lead:read', (url) =>
        url.endsWith('/me')
          ? json({ me })
          : json({ error: 'consent_required', message: 'A new version asks again' }, 409),
      );
      await zixip.me();
      const first = zixip.contacts.list();
      const settled = await Promise.race([
        first.then(
          () => 'settled',
          () => 'settled',
        ),
        new Promise((r) => setTimeout(() => r('pending'), 20)),
      ]);
      expect(settled).toBe('pending');
      expect(reloads).toBe(1);
      // A second one right after doesn't loop: it throws.
      expect(await rejection(() => zixip.contacts.list())).toMatchObject({
        code: 'consent_required',
      });
      expect(reloads).toBe(1);
    } finally {
      g.location = saved.location;
      g.sessionStorage = saved.sessionStorage;
    }
  });

  test('a site without declared access keeps the plain client; me() needs a member site', async () => {
    const doc = {
      querySelector: (selector: string) => {
        const name = /meta\[name="([^"]+)"\]/.exec(selector)?.[1] ?? '';
        const meta: Record<string, string> = {
          'zixip-site': SITE,
          'zixip-api': 'https://acme.zixip.app/_zixip',
        };
        return name in meta ? { getAttribute: () => meta[name] ?? null } : null;
      },
    };
    const zixip = Zixip.forSite({ document: doc, fetch: async () => json({}) });
    expect(await rejection(() => zixip.me())).toMatchObject({ code: 'not_a_site_member' });
  });
});

describe('QR codes', () => {
  /** Dark modules outside the three finder patterns, straight from the encoder. */
  function dataModules(data: string): { size: number; dark: number } {
    const qr = encode(data, { ecc: 'M', border: 0 });
    const n = qr.size;
    const inFinder = (x: number, y: number) =>
      [
        [0, 0],
        [n - 7, 0],
        [0, n - 7],
      ].some(([fx, fy]) => x >= fx! && x < fx! + 7 && y >= fy! && y < fy! + 7);
    let dark = 0;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) if (qr.data[y]?.[x] && !inFinder(x, y)) dark++;
    return { size: n, dark };
  }

  test('draws every module of a known input as one dot', () => {
    const data = 'https://cafeluna.zixip.app';
    const { size, dark } = dataModules(data);
    expect(size).toBe(25); // version 2
    const svg = qrSvg(data);
    expect(svg).toStartWith('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toEndWith('</svg>');
    expect(svg).toContain(`viewBox="0 0 ${size + 8} ${size + 8}"`);
    const modules = /<path fill="#000000" d="([^"]*)"\/>/.exec(svg)?.[1] ?? '';
    // A dot is two arcs: count the dots.
    expect(modules.match(/M/g)?.length).toBe(dark);
    expect(svg).toContain('<rect width="33" height="33" fill="#FFFFFF"/>');
  });

  test('options: colors, transparent, margin, size, square modules, frame, logo', () => {
    const svg = qrSvg('hello', {
      color: '#0E8B6C',
      background: null,
      margin: 2,
      size: 300,
      modules: 'square',
      finders: 'circle',
    });
    expect(svg).not.toContain('<rect');
    expect(svg).toContain('fill="#0E8B6C"');
    expect(svg).toContain('viewBox="0 0 25 25" width="300" height="300"');
    const framed = qrSvg('hello', {
      frame: { style: 'banner', text: 'Scan <me>', color: '#111111' },
    });
    expect(framed).toContain('>Scan &lt;me&gt;</text>');
    const logo = qrSvg('hello', { logo: { src: 'data:image/png;base64,AAAA', size: 0.2 } });
    expect(logo).toContain('xlink:href="data:image/png;base64,AAAA"');
    expect(
      qrSvg('hello', { logo: { src: 'https://evil.example/x.png', size: 0.2 } }),
    ).not.toContain('<image');
  });

  test('links.qrSvg encodes the link’s /Q/ address in its saved design', async () => {
    const link = {
      id: 'l1',
      qrDesign: {
        v: 1,
        fg: '#123456',
        bg: '#FFFFFF',
        modules: 'rounded',
        finders: 'square',
        logo: null,
        frame: null,
      },
      entryPoints: [
        { kind: 'slug', key: 'cafe', host: 'zixip.to', status: 'active' },
        { kind: 'code', key: 'AB12CD34', host: 'zixip.to', status: 'active' },
      ],
    };
    const m = api({
      'GET /links/l1': () => ({ link }),
      'GET /links/l2': () => ({ link: { id: 'l2', entryPoints: [] } }),
    });
    const svg = await m.zixip.links.qrSvg('l1', { size: 256 });
    expect(svg).toBe(
      qrSvg('HTTPS://ZIXIP.TO/Q/AB12CD34', {
        color: '#123456',
        background: '#FFFFFF',
        modules: 'rounded',
        finders: 'square',
        logo: null,
        frame: null,
        size: 256,
      }),
    );
    expect(await m.zixip.links.qrSvg('l2').catch((e: ZixipError) => e.code)).toBe('no_code');
    expect(await m.zixip.links.qrSvg('nope').catch((e: ZixipError) => e.code)).toBe('not_found');
  });
});

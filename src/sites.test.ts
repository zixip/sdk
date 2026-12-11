import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { encode } from 'uqr';
import { ValidationError, Zixip, ZixipError, qrSvg, sitePath } from './index.ts';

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
    expect(Zixip.siteMeta(doc)).toEqual({ siteId: SITE, apiUrl: 'https://app.zixip.com/api' });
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

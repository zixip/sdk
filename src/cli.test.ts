/** The `zixip` command: login and config, friendly errors, exit codes, and the new commands. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type CliDeps, main } from './cli-main.ts';
import { refreshSignIn } from './cli-login.ts';

const ORG = '0193a5b4-0000-7000-8000-000000000001';
const KEY = 'zx_live_abcd1234_secret';
let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zixip-cli-'));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

type Route = (url: URL, init: RequestInit) => Response | undefined;

/** Runs the CLI against a fake API; returns what it printed and its exit code. */
async function run(argv: string[], routes: Route[] = [], extra: CliDeps = {}) {
  let out = '';
  let err = '';
  const calls: { url: string; init: RequestInit }[] = [];
  const code = await main(argv, {
    env: {},
    configFile: join(dir, 'config.json'),
    stdout: (t) => void (out += t),
    stderr: (t) => void (err += t),
    fetch: async (url, init) => {
      calls.push({ url, init });
      const u = new URL(url);
      if (u.pathname.endsWith('/key')) {
        return Response.json({
          key: {
            id: 'k1',
            name: 'Laptop',
            prefix: 'zx_live_abcd',
            access: 'write',
            permissions: [],
          },
          org: { id: ORG, name: 'Cafe Luna', handle: 'cafeluna', brand: 'zixip' },
        });
      }
      for (const route of routes) {
        const res = route(u, init);
        if (res) return res;
      }
      return Response.json({ error: 'not_found', message: 'Not found' }, { status: 404 });
    },
    ...extra,
  });
  return { code, out, err, calls };
}

describe('arguments and exit codes', () => {
  test('--help says the API is on every plan; no command is a usage error', async () => {
    const help = await run(['--help']);
    expect(help.code).toBe(0);
    expect(help.out).toContain('every Zixip plan');
    expect(help.out).toContain('Signs in through your browser');
    expect((await run([])).code).toBe(2);
  });

  test('unknown flags and commands are refused with exit code 2, no stack', async () => {
    const flag = await run(['sites', '--nope', '--api-key', KEY]);
    expect(flag.code).toBe(2);
    expect(flag.err).toBe('Unknown option --nope. Run zixip --help\n');
    const command = await run(['nope']);
    expect(command.code).toBe(2);
    expect(command.err).toContain('Unknown command: nope');
  });

  test('without a key it says how to get one', async () => {
    const r = await run(['sites']);
    expect(r.code).toBe(2);
    expect(r.err).toContain('Not signed in. Run zixip login');
  });

  test('a plan without the API says so, exit code 1', async () => {
    const r = await run(
      ['links', '--api-key', KEY],
      [
        () =>
          Response.json(
            {
              error: 'entitlement_required',
              message: 'Needs api.enabled',
              details: { entitlement: 'api.enabled' },
            },
            { status: 403 },
          ),
      ],
    );
    expect(r.code).toBe(1);
    expect(r.err).toContain("doesn't include the API");
    expect(r.err).not.toContain('at ');
  });

  test('an unexpected error is one line (ZIXIP_DEBUG adds the stack)', async () => {
    const boom = () => {
      throw new Error('boom');
    };
    const r = await run(['links', '--api-key', KEY], [boom]);
    expect(r.code).toBe(1);
    expect(r.err).toContain('boom');
    expect(r.err.split('\n').filter(Boolean)).toHaveLength(1);
  });
});

describe('login', () => {
  test('checks the key, saves it (0600) and later commands use it', async () => {
    const r = await run(['login', '--api-key', KEY]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('Signed in to Cafe Luna');
    const file = join(dir, 'config.json');
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ apiKey: KEY });
    if (process.platform !== 'win32') expect((await stat(file)).mode & 0o777).toBe(0o600);

    const sites = await run(
      ['sites'],
      [
        (u) =>
          u.pathname.endsWith('/sites')
            ? Response.json({ sites: [], max: 1, canPublish: true, storage: {} })
            : undefined,
      ],
    );
    expect(sites.code).toBe(0);
    expect(new Headers(sites.calls[0]!.init.headers).get('authorization')).toBe(`Bearer ${KEY}`);
    expect(sites.calls[0]?.init.redirect).toBe('manual');
    for (const other of [
      'https://other.example/api',
      'https://app.zixip.com/alternate',
      'http://localhost:3000/api',
    ]) {
      const blocked = await run(['sites', '--base-url', other]);
      expect(blocked.code).toBe(2);
      expect(blocked.calls).toHaveLength(0);
      expect(blocked.err).not.toContain(KEY);
    }

    expect((await run(['logout'])).code).toBe(0);
    expect((await run(['sites'])).code).toBe(2);
  });

  test('allows an explicit dev API without forwarding environment credentials across addresses', async () => {
    for (const other of [
      'http://other.example/api',
      'https://user@api.example/',
      'https://api.example/api?config=x',
      'ftp://localhost/api',
      'not a URL',
    ]) {
      const r = await run(['sites', '--base-url', other, '--api-key', KEY]);
      expect(r.code).toBe(2);
      expect(r.calls).toHaveLength(0);
    }
    const local = 'http://localhost:3000/api';
    const env = { ZIXIP_API_KEY: KEY, ZIXIP_BASE_URL: local + '/' };
    const ok = await run(['login', '--key', '--base-url', local], [], {
      env,
      configFile: join(dir, 'local.json'),
    });
    expect(ok.code).toBe(0);
    expect(ok.calls[0]?.url).toBe(local + '/key');
    const refused = await run(['sites', '--base-url', 'https://other.example/api'], [], { env });
    expect(refused.code).toBe(2);
    expect(refused.calls).toHaveLength(0);
  });

  test('refuses a publishable key', async () => {
    const r = await run(['login', '--api-key', 'zx_pub_abc']);
    expect(r.code).toBe(2);
    expect(r.err).toContain('publishable');
  });
});

describe('commands', () => {
  const link = {
    id: '0193a5b4-0000-7000-8000-0000000000ll',
    name: 'Menu',
    status: 'active',
    qr: true,
    target: { type: 'url', url: 'https://cafe.co/menu' },
    entryPoints: [{ kind: 'code', key: 'AB12CD', host: 'zixip.to', status: 'active' }],
  };
  const linkRoutes: Route[] = [
    (u, init) =>
      u.pathname.endsWith('/links') && init.method === 'GET'
        ? Response.json({ links: [link], next: null })
        : undefined,
    (u, init) =>
      u.pathname.endsWith('/target') && init.method === 'PUT'
        ? Response.json({
            link: { id: link.id, revNo: 2, target: JSON.parse(init.body as string).target },
          })
        : undefined,
  ];

  test('links lists short addresses; links set finds a link by code', async () => {
    const list = await run(['links', '--api-key', KEY], linkRoutes);
    expect(list.out).toContain('zixip.to/AB12CD');
    const set = await run(['links', 'set', 'ab12cd', 'cafe.co/new', '--api-key', KEY], linkRoutes);
    expect(set.code).toBe(0);
    expect(set.out).toBe('zixip.to/AB12CD now goes to https://cafe.co/new\n');
  });

  test('orders get and update keep the seller-approved version, reject incomplete files, and list by task', async () => {
    const id = '0193a5b4-0000-7000-8000-000000000010';
    const file = join(dir, 'order-change.json');
    const receipt = { version: 6, change: { action: 'payment', amountMinor: 250, method: 'cash' } };
    const order = {
      id,
      version: 6,
      stage: 'preparing',
      number: 18,
      status: 'confirmed',
      balance: { state: 'partial' },
    };
    const routes: Route[] = [
      (url, init) => {
        if (url.pathname.endsWith('/orders')) {
          expect(url.searchParams.get('stage')).toBe('preparing');
          expect(url.searchParams.get('attention')).toBe('balance_due');
          return Response.json({ orders: [order], nextCursor: null, canWrite: true });
        }
        if (url.pathname.endsWith('/orders/' + id)) return Response.json({ order });
        if (url.pathname.endsWith('/orders/' + id + '/updates')) {
          expect(init.method).toBe('POST');
          expect(typeof init.body === 'string' && JSON.parse(init.body)).toEqual(receipt);
          expect(new Headers(init.headers).has('idempotency-key')).toBe(true);
          return Response.json({ order: { ...order, version: 7 } });
        }
      },
    ];
    const issue = (...args: string[]) =>
      run(['orders', ...args, '--json', '--api-key', KEY], routes);
    expect(
      JSON.parse((await issue('--stage', 'preparing', '--attention', 'balance_due')).out),
    ).toEqual([order]);
    expect((await issue('--stage', 'unknown')).code).toBe(2);
    expect(JSON.parse((await issue('get', id)).out)).toEqual(order);
    await writeFile(file, JSON.stringify(receipt.change));
    expect((await issue('update', id, file)).code).toBe(2);
    await writeFile(file, JSON.stringify(receipt));
    expect(JSON.parse((await issue('update', id, file)).out).version).toBe(7);
  });

  test('email-flows cannot set recipients, send now or enable a rule', async () => {
    const draft = [
      'email-flows',
      'draft',
      'order_received',
      '--subject',
      'Order received',
      '--body',
      'Thank you',
    ];
    for (const argv of [
      ['email-flows', 'enable', 'deal_won'],
      [...draft, '--to', 'x@example.com'],
      [...draft, '--send'],
      [...draft, '--enabled'],
      [...draft, '--rule-version', 'old'],
      [...draft, '--draft-id', 'old'],
      [...draft, 'extra'],
      ['email-flows', 'draft', 'unknown', '--subject', 'X', '--body', 'Y'],
    ]) {
      const result = await run([...argv, '--api-key', KEY]);
      expect(result.code).toBe(2);
      expect(result.calls).toHaveLength(0);
    }
  });

  test('--json prints the answer as JSON only', async () => {
    const r = await run(['links', '--json', '--api-key', KEY], linkRoutes);
    expect(JSON.parse(r.out)[0].id).toBe(link.id);
  });

  test('pages show their short addresses, never the zixip.app one', async () => {
    const r = await run(
      ['pages', '--api-key', KEY],
      [
        (u) =>
          u.pathname.endsWith('/pages')
            ? Response.json({
                pages: [
                  {
                    id: 'p1',
                    title: 'Cafe',
                    kind: 'profile',
                    status: 'active',
                    url: 'https://zixip.app/cafe',
                    share: ['zixip.to/cafe'],
                  },
                ],
                max: 3,
              })
            : undefined,
      ],
    );
    expect(r.out).toContain('zixip.to/cafe');
    expect(r.out).not.toContain('zixip.app');
  });

  test('sites rollback serves the version before the live one', async () => {
    const site = {
      id: 's1',
      slug: 'cafe',
      url: 'https://cafe.zixip.app',
      published: { versionNo: 3 },
      versions: [3, 2, 1].map((n) => ({ versionNo: n, safety: n === 2 ? 'blocked' : 'clean' })),
    };
    const r = await run(
      ['sites', 'rollback', 'cafe', '--api-key', KEY],
      [
        (u) =>
          u.pathname.endsWith('/sites')
            ? Response.json({ sites: [site], max: 1, canWrite: true })
            : undefined,
        (u) => (u.pathname.endsWith('/sites/s1') ? Response.json({ site }) : undefined),
        (u) => (u.pathname.endsWith('/versions/1/publish') ? Response.json({ site }) : undefined),
      ],
    );
    expect(r.err).toBe('');
    expect(r.out).toContain('now serves version 1');
  });
});

describe('zixip login through the browser', () => {
  test('ignores malformed token responses and never prints a remote error body', async () => {
    const renew = (json: unknown, status = 200) =>
      refreshSignIn(
        'http://localhost:3000/api',
        async () => Response.json(json, { status }),
        'token',
      );
    const ok = { access_token: 'test', refresh_token: 'example' };
    for (const data of [
      null,
      {},
      { ...ok, refresh_token: 1 },
      { ...ok, access_token: '' },
      { ...ok, expires_in: 'unexpected' },
    ]) {
      await expect(renew(data)).rejects.toThrow('Invalid sign-in response');
    }
    await expect(renew({ error_description: 'untrusted' }, 400)).rejects.toThrow(
      'Zixip refused the sign-in (HTTP 400).',
    );
  });

  test('opens the sign-in, waits for Allow on a loopback address, saves and refreshes the tokens', async () => {
    const file = join(dir, 'browser.json');
    let asked: URL | undefined;
    const tokenCalls: URLSearchParams[] = [];
    let n = 0;
    const fakeApi: CliDeps['fetch'] = async (url, init) => {
      const u = new URL(url);
      if (u.pathname.startsWith('/api/oauth/')) expect(init.redirect).toBe('error');
      if (u.pathname === '/api/oauth/token') {
        const fields = new URLSearchParams(typeof init.body === 'string' ? init.body : '');
        tokenCalls.push(fields);
        n += 1;
        // The first pair is already expiring, so the next command refreshes it.
        return Response.json({
          access_token: `zx_oat_access${n}`,
          refresh_token: `zx_ort_refresh${n}`,
          expires_in: n === 1 ? 30 : 3600,
          token_type: 'Bearer',
        });
      }
      if (u.pathname === '/api/key') {
        return Response.json({
          key: {
            id: 'k1',
            name: 'Zixip CLI',
            prefix: 'zx_app_x',
            access: 'write',
            permissions: [],
          },
          org: { id: ORG, name: 'Cafe Luna', handle: 'cafeluna', brand: 'zixip' },
        });
      }
      if (u.pathname === '/api/oauth/revoke') return new Response(null, { status: 200 });
      if (u.pathname.endsWith('/usage')) {
        return Response.json({
          plan: { code: 'free', name: 'Free' },
          usage: {},
          near_limit: [],
        });
      }
      return Response.json({ error: 'not_found', message: 'Not found' }, { status: 404 });
    };
    let out = '';
    const code = await main(['login'], {
      env: {},
      configFile: file,
      stdout: (t) => void (out += t),
      stderr: () => {},
      fetch: fakeApi,
      // The "browser": read the request, then come back to the CLI's loopback with a code.
      openUrl: (url) => {
        asked = new URL(url);
        const back = new URL(asked.searchParams.get('redirect_uri')!);
        back.searchParams.set('code', 'zx_oac_code');
        back.searchParams.set('state', asked.searchParams.get('state')!);
        void fetch(back);
      },
    });
    expect(code).toBe(0);
    expect(asked?.origin + asked!.pathname).toBe('https://app.zixip.com/api/oauth/authorize');
    expect(asked?.searchParams.get('client_id')).toBe('https://zixip.com/oauth/cli.json');
    expect(asked?.searchParams.get('resource')).toBe('https://app.zixip.com/api');
    expect(asked?.searchParams.get('code_challenge_method')).toBe('S256');
    expect(asked?.searchParams.get('redirect_uri')).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/callback$/,
    );
    expect(tokenCalls[0]?.get('grant_type')).toBe('authorization_code');
    expect(tokenCalls[0]?.get('code')).toBe('zx_oac_code');
    expect(tokenCalls[0]?.get('code_verifier')).toMatch(/^[\w-]{43}$/);
    expect(out).toContain('Signed in to Cafe Luna (write)');
    const saved = JSON.parse(await readFile(file, 'utf8'));
    expect(saved.signIn.access).toBe('zx_oat_access1');
    expect((await stat(file)).mode & 0o777).toBe(0o600);

    const blocked = await run(['whoami'], [], {
      configFile: file,
      env: { ZIXIP_BASE_URL: 'https://other.example/api' },
    });
    expect(blocked.code).toBe(2);
    expect(blocked.calls).toHaveLength(0);
    expect(blocked.err).not.toContain(saved.signIn.refresh);
    // The next command trades the expiring pair first and uses the new access token.
    const seen: string[] = [];
    const next = await main(['whoami'], {
      env: {},
      configFile: file,
      stdout: () => {},
      stderr: () => {},
      fetch: async (url, init) => {
        seen.push(new Headers(init.headers).get('authorization') ?? '');
        return fakeApi(url, init);
      },
    });
    expect(next).toBe(0);
    expect(tokenCalls[1]?.get('grant_type')).toBe('refresh_token');
    expect(tokenCalls[1]?.get('refresh_token')).toBe('zx_ort_refresh1');
    expect(seen).toContain('Bearer zx_oat_access2');
    expect(JSON.parse(await readFile(file, 'utf8')).signIn.refresh).toBe('zx_ort_refresh2');

    // Signing out disconnects the sign-in on Zixip's side and forgets it here.
    const revoked: string[] = [];
    await main(['logout'], {
      env: {},
      configFile: file,
      stdout: () => {},
      stderr: () => {},
      fetch: async (url, init) => {
        if (url.endsWith('/oauth/revoke') && typeof init.body === 'string') revoked.push(init.body);
        return fakeApi(url, init);
      },
    });
    expect(revoked[0]).toContain('token=zx_ort_refresh2');
    expect(await stat(file).catch(() => null)).toBeNull();
  });
});

describe('offline site and team tool starters', () => {
  test.each([false, true])(
    'makes a publishable folder without a key, private = %s',
    async (tool) => {
      const path = join(dir, tool ? 'team' : 'website');
      const init = await run([
        'init',
        path,
        '--lang',
        'es',
        '--name',
        'Ana & <Studio>',
        ...(tool ? ['--private'] : []),
        '--json',
      ]);
      expect(init.code).toBe(0);
      expect(init.calls).toHaveLength(0);
      const access = tool ? ['lead:read'] : [];
      expect(JSON.parse(init.out)).toMatchObject({
        access,
        visibility: tool ? 'private' : 'public',
      });
      const html = await readFile(join(path, 'index.html'), 'utf8');
      expect(html).toContain('Ana &amp; &lt;Studio&gt;');
      expect(html).toContain('lang="es"');
      expect(html).toContain(tool ? 'Mis seguimientos pendientes' : 'Enviar mensaje');
      expect(html).not.toContain('{{');
      expect(html).not.toContain(KEY);
      expect((await run(['init', path])).code).toBe(2);
      expect(await readFile(join(path, 'index.html'), 'utf8')).toBe(html);
      const check = await run([
        'deploy',
        path,
        '--dry-run',
        '--json',
        ...(tool ? ['--private', '--access', access.join(',')] : []),
      ]);
      expect(check.code).toBe(0);
      expect(check.calls).toHaveLength(0);
      expect(JSON.parse(check.out)).toMatchObject({ access, files: 3, warnings: [] });
    },
  );

  test('requires one new folder and supports only translated languages', async () => {
    for (const args of [[], ['a', 'b'], [join(dir, 'wrong-lang'), '--lang', 'zz']]) {
      expect((await run(['init', ...args])).code).toBe(2);
    }
  });
});

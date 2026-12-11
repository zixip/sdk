/** The `zixip` command: login and config, friendly errors, exit codes, and the new commands. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type CliDeps, main } from './cli-main.ts';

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
    expect(help.out).toContain('works on every Zixip plan');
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
    expect(r.err).toContain('zixip login');
    expect(r.err).toContain('Integrations → AI apps and API keys');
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

    expect((await run(['logout'])).code).toBe(0);
    expect((await run(['sites'])).code).toBe(2);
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
          u.pathname.endsWith('/sites') ? Response.json({ sites: [site], max: 1 }) : undefined,
        (u) => (u.pathname.endsWith('/sites/s1') ? Response.json({ site }) : undefined),
        (u) => (u.pathname.endsWith('/versions/1/publish') ? Response.json({ site }) : undefined),
      ],
    );
    expect(r.err).toBe('');
    expect(r.out).toContain('now serves version 1');
  });
});

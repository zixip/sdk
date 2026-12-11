import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from './cli-main.ts';
import { ValidationError, Zixip } from './index.ts';
import { deployDir, findSiteDir, inspectSiteFiles, readSiteDir } from './node.ts';

const ORG = '0193a5b4-0000-7000-8000-000000000001';
const SITE = '0193a5b4-0000-7000-8000-0000000000aa';
const KEY = `zx_live_abcd1234_${'x'.repeat(43)}`;
const sha = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zixip-site-'));
  await mkdir(join(dir, 'assets'));
  await mkdir(join(dir, 'node_modules', 'x'), { recursive: true });
  await mkdir(join(dir, '.git'));
  await writeFile(join(dir, 'index.html'), '<!doctype html><h1>Hi</h1>');
  await writeFile(join(dir, 'assets', 'app.js'), 'console.log(1)');
  await writeFile(join(dir, 'assets', 'logo.png'), new Uint8Array([1, 2, 3]));
  await writeFile(join(dir, '.DS_Store'), 'x');
  await writeFile(join(dir, '.git', 'HEAD'), 'x');
  await writeFile(join(dir, 'node_modules', 'x', 'index.js'), 'x');
  await writeFile(join(dir, 'README.md'), '# notes');
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

interface Call {
  method: string;
  path: string;
  body: unknown;
}

/** The API double: no sites yet, nothing uploaded yet. */
function mockApi() {
  const calls: Call[] = [];
  const created = {
    id: SITE,
    slug: 'cafeluna',
    name: 'Café Luna',
    url: 'https://cafeluna.zixip.app',
  };
  const fetch = async (input: string, init: RequestInit): Promise<Response> => {
    const url = new URL(input);
    const path = url.pathname.replace(`/api/orgs/${ORG}`, '');
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    const method = init.method ?? 'GET';
    calls.push({ method, path: `${path}${url.search}`, body });
    const reply = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    if (path.endsWith('/key')) {
      return reply({ key: {}, org: { id: ORG } });
    }
    if (method === 'GET' && path === '/sites') {
      return reply({ sites: [], max: 3, storage: { usedBytes: 0, maxBytes: 1 }, canWrite: true });
    }
    if (method === 'POST' && path === '/sites') return reply({ site: created }, 201);
    if (method === 'PATCH' && path === `/sites/${SITE}`) {
      const { gtmId } = body as { gtmId: string | null };
      if (gtmId === 'GTM-YOUNG1') {
        return reply(
          {
            error: 'forbidden',
            message: 'Tag Manager opens after your first two weeks',
            details: { field: 'gtmId', reason: 'too_new' },
          },
          403,
        );
      }
      return reply({ site: { ...created, state: 'live', domains: [], gtmId } });
    }
    if (path === '/site-files/check')
      return reply({ missing: (body as { hashes: string[] }).hashes });
    if (method === 'PUT') return reply({ file: {} }, 201);
    if (path.endsWith('/deploy')) {
      return reply(
        {
          deploy: { versionNo: 1, files: 3, bytes: 43, safety: 'pending', reasons: [] },
          site: { ...created, state: 'live', domains: [] },
        },
        201,
      );
    }
    return reply({ error: 'not_found' }, 404);
  };
  return { calls, fetch };
}

describe('readSiteDir', () => {
  test('walks the folder, leaving out hidden files and node_modules', async () => {
    const read = await readSiteDir(dir, { skipUnsupported: true });
    expect(read.files.map((f) => f.path)).toEqual([
      'assets/app.js',
      'assets/logo.png',
      'index.html',
    ]);
    expect(read.skipped).toEqual(['README.md']);
    expect(read.bytes).toBe(26 + 14 + 3);
  });

  test('names what a site can’t serve, and what to do about it', async () => {
    const error = await readSiteDir(dir).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as Error).message).toContain('README.md');
    expect((error as Error).message).toContain('--skip-unsupported');
    expect(await readSiteDir(join(dir, 'nope')).catch((e: Error) => e.message)).toContain(
      'No such folder',
    );
    expect(await readSiteDir(join(dir, 'assets')).catch((e: Error) => e.message)).toContain(
      'no index.html',
    );
  });
});

describe('findSiteDir', () => {
  test('uses the folder, or the build folder under it', async () => {
    expect(await findSiteDir(dir)).toEqual({ dir, detected: false });
    const project = await mkdtemp(join(tmpdir(), 'zixip-project-'));
    try {
      await mkdir(join(project, 'public'));
      await writeFile(join(project, 'public', 'index.html'), '<div id="root"></div>');
      await writeFile(
        join(project, 'package.json'),
        JSON.stringify({ scripts: { build: 'vite build' } }),
      );
      // public/ of an unbuilt app is a template: not the site.
      expect(await findSiteDir(project).catch((e: Error) => e.message)).toContain(
        'Run the build first',
      );
      await mkdir(join(project, 'dist'));
      await writeFile(join(project, 'dist', 'index.html'), '<h1>Built</h1>');
      expect(await findSiteDir(project)).toEqual({ dir: join(project, 'dist'), detected: true });
    } finally {
      await rm(project, { recursive: true, force: true });
    }
  });

  test('says how to get a static build', async () => {
    const next = await mkdtemp(join(tmpdir(), 'zixip-next-'));
    const wp = await mkdtemp(join(tmpdir(), 'zixip-wp-'));
    try {
      await writeFile(join(next, 'next.config.mjs'), 'export default {}');
      await writeFile(join(next, 'package.json'), '{}');
      expect(await findSiteDir(next).catch((e: Error) => e.message)).toContain("output: 'export'");
      await writeFile(join(wp, 'wp-config.php'), '<?php');
      expect(await findSiteDir(wp).catch((e: Error) => e.message)).toContain('Simply Static');
    } finally {
      await rm(next, { recursive: true, force: true });
      await rm(wp, { recursive: true, force: true });
    }
  });

  test('server code gets its own explanation', async () => {
    const php = await mkdtemp(join(tmpdir(), 'zixip-php-'));
    try {
      await writeFile(join(php, 'index.html'), '<h1>Hi</h1>');
      await writeFile(join(php, 'contact.php'), '<?php mail();');
      expect(await readSiteDir(php).catch((e: Error) => e.message)).toContain(
        'contact.php is server code',
      );
    } finally {
      await rm(php, { recursive: true, force: true });
    }
  });
});

describe('inspectSiteFiles', () => {
  test('finds what breaks on a static site, once per kind and file', () => {
    const html = `<!doctype html>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC"></script>
<script>!function(f,b,e,v){}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');</script>
<form action="https://formspree.io/f/abc" method="post"></form>
<form action="https://formspree.io/f/other" method="post"></form>
<form method="post" action="/contact.php"></form>
<form data-zixip-form method="post" action="/x"></form>
<form role="search"><input name="q"></form>
<form action="https://app.zixip.com/api/capture" method="post"></form>`;
    const js = "fetch('/api/subscribe', { method: 'POST' }); fetch('/wp-json/wp/v2/posts')";
    const warnings = inspectSiteFiles([
      { path: 'index.html', content: html },
      { path: 'app.js', content: new TextEncoder().encode(js) },
      { path: 'clean.html', content: '<form data-zixip-form></form>' },
      { path: 'logo.png', content: new Uint8Array([1]) },
    ]);
    expect(warnings.map((w) => `${w.path} ${w.kind}`)).toEqual([
      'index.html form_external',
      'index.html form_server',
      'index.html tag_snippet',
      'index.html meta_pixel',
      'app.js wordpress',
      'app.js server_call',
    ]);
    expect(warnings[0]!.message).toContain('formspree.io');
    expect(warnings[1]!.message).toContain('/contact.php');
  });
});

describe('deployDir', () => {
  test('creates the site and uploads the folder', async () => {
    const m = mockApi();
    const zixip = new Zixip({ apiKey: KEY, orgId: ORG, fetch: m.fetch, maxRetries: 0 });
    const result = await deployDir(zixip, dir, {
      site: 'cafeluna',
      name: 'Café Luna',
      skipUnsupported: true,
      note: 'v1',
    });
    expect(result).toMatchObject({
      url: 'https://cafeluna.zixip.app',
      created: true,
      uploaded: 3,
    });
    expect(result.skipped).toEqual(['README.md']);
    expect(result.warnings).toEqual([]);
    expect(m.calls.find((c) => c.method === 'POST' && c.path === '/sites')?.body).toEqual({
      name: 'Café Luna',
      slug: 'cafeluna',
    });
    expect(
      m.calls.filter((c) => c.method === 'PUT').map((c) => decodeURIComponent(c.path)),
    ).toContain(`/site-files/${sha('console.log(1)')}?path=assets/app.js&site=${SITE}`);
    expect(m.calls.find((c) => c.path.endsWith('/deploy'))?.body).toEqual({
      files: [
        { path: 'assets/app.js', sha256: sha('console.log(1)') },
        { path: 'assets/logo.png', sha256: sha(new Uint8Array([1, 2, 3])) },
        { path: 'index.html', sha256: sha('<!doctype html><h1>Hi</h1>') },
      ],
      note: 'v1',
    });
  });
});

describe('zixip CLI', () => {
  async function run(argv: string[], env: Record<string, string | undefined>) {
    const out: string[] = [];
    const err: string[] = [];
    const saved = { ...process.env };
    const write = process.stdout.write.bind(process.stdout);
    const writeErr = process.stderr.write.bind(process.stderr);
    const m = mockApi();
    const fetchBefore = globalThis.fetch;
    Object.assign(process.env, env);
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
    process.stdout.write = (s: string) => out.push(s) > 0;
    process.stderr.write = (s: string) => err.push(s) > 0;
    globalThis.fetch = m.fetch as typeof fetch;
    try {
      const code = await main(argv);
      return { code, out: out.join(''), err: err.join(''), calls: m.calls };
    } finally {
      process.stdout.write = write;
      process.stderr.write = writeErr;
      globalThis.fetch = fetchBefore;
      process.env = saved;
    }
  }

  test('deploy prints the live URL', async () => {
    const result = await run(['deploy', dir, '--site', 'cafeluna', '--skip-unsupported', '--spa'], {
      ZIXIP_API_KEY: KEY,
      ZIXIP_BASE_URL: 'http://localhost:3000/api',
    });
    expect(result.err).toBe('');
    expect(result.code).toBe(0);
    expect(result.out).toContain('skipped README.md');
    expect(result.out).toContain('Live at https://cafeluna.zixip.app');
    expect(result.calls.find((c) => c.path.endsWith('/deploy'))?.body).toMatchObject({ spa: true });
  });

  test('deploy --private makes the site private before any file goes up', async () => {
    const result = await run(
      ['deploy', dir, '--site', 'cafeluna', '--skip-unsupported', '--private'],
      {
        ZIXIP_API_KEY: KEY,
      },
    );
    expect(result.err).toBe('');
    expect(result.code).toBe(0);
    const create = result.calls.findIndex((c) => c.method === 'POST' && c.path === '/sites');
    expect(result.calls[create]?.body).toMatchObject({ slug: 'cafeluna', visibility: 'private' });
    const firstUpload = result.calls.findIndex((c) => c.method === 'PUT');
    expect(firstUpload).toBeGreaterThan(create);
    // No public-then-private switch after the files are live.
    expect(result.calls.some((c) => c.method === 'PATCH')).toBe(false);
    expect(result.out).toContain('Private: only signed-in members');
  });

  test('deploy finds the build folder, sets Tag Manager and prints warnings', async () => {
    const project = await mkdtemp(join(tmpdir(), 'zixip-cli-'));
    try {
      await mkdir(join(project, 'out'));
      await writeFile(
        join(project, 'out', 'index.html'),
        '<form action="https://formspree.io/f/x" method="post"></form>',
      );
      const result = await run(['deploy', project, '--site', 'cafeluna', '--gtm', 'gtm-ab12cd3'], {
        ZIXIP_API_KEY: KEY,
      });
      expect(result.err).toBe('');
      expect(result.code).toBe(0);
      expect(result.out).toContain(`Found the site in ${join(project, 'out')}`);
      expect(result.out).toContain('Google Tag Manager: gtm-ab12cd3');
      expect(result.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
        gtmId: 'gtm-ab12cd3',
      });
      expect(result.out).toContain('1 thing(s) may not work on the live site');
      expect(result.out).toContain('formspree.io');

      // A refused Tag Manager doesn't fail a deploy that went live.
      const young = await run(['deploy', project, '--site', 'cafeluna', '--gtm', 'GTM-YOUNG1'], {
        ZIXIP_API_KEY: KEY,
      });
      expect(young.code).toBe(0);
      expect(young.out).toContain('Google Tag Manager not set: Tag Manager opens after');
      expect(young.out).toContain('Live at');
      const off = await run(['deploy', project, '--site', 'cafeluna', '--gtm', 'off'], {
        ZIXIP_API_KEY: KEY,
      });
      expect(off.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ gtmId: null });
      expect(off.out).toContain('Google Tag Manager removed');
    } finally {
      await rm(project, { recursive: true, force: true });
    }
  });

  test('usage errors exit 2; API errors exit 1', async () => {
    expect((await run(['deploy', dir, '--site', 'x'], { ZIXIP_API_KEY: undefined })).code).toBe(2);
    expect((await run(['deploy', dir], { ZIXIP_API_KEY: KEY })).err).toContain('--site');
    const refused = await run(['deploy', dir, '--site', 'cafeluna'], { ZIXIP_API_KEY: KEY });
    expect(refused.code).toBe(1);
    expect(refused.err).toContain('README.md');
    expect((await run(['--help'], {})).out).toContain('zixip deploy [dir]');
  });

  test('sites lists the workspace’s sites', async () => {
    const result = await run(['sites'], { ZIXIP_API_KEY: KEY });
    expect(result.code).toBe(0);
    expect(result.out).toContain('No sites yet');
  });
});

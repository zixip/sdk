/// <reference types="node" />
/**
 * What the `zixip` command does (`src/cli.ts` runs it). The credential comes from `--api-key`, then
 * `ZIXIP_API_KEY`, then the file `zixip login` writes (`~/.config/zixip/config.json`): a sign-in
 * through the browser (refreshed as it expires, src/cli-login.ts) or a saved key.
 *
 * Each command lists the flags it takes; anything else is refused. Exit codes: 0 done, 1 the API
 * or the network refused, 2 a mistake in the command. Errors print one line, never a stack trace
 * (set ZIXIP_DEBUG=1 to see one).
 */
import { readFileSync } from 'node:fs';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { VERSION } from './base.ts';
import { Zixip } from './client.ts';
import {
  SignInError,
  type SignInTokens,
  browserSignIn,
  openInBrowser,
  refreshSignIn,
  revokeSignIn,
} from './cli-login.ts';
import { EntitlementError, ZixipError } from './errors.ts';
import type { FetchLike } from './http.ts';
import { deployDir, findSiteDir } from './node.ts';
import type { Link } from './resources/links.ts';
import type { Site, SiteDetail } from './resources/sites.ts';

const HELP = `zixip ${VERSION}: your Zixip workspace from the terminal

Works on every Zixip plan, Free included. Sign in once with zixip login: Zixip opens in your
browser, you pick the workspace and select Allow. No key needed.

Account:
  zixip login                       Signs in through your browser (no key to copy)
  zixip login --key                 Saves an API key instead (asks for it; or --api-key <key>)
  zixip logout                      Signs out on this computer and disconnects the sign-in
  zixip whoami                      The key, the workspace, its plan and usage

Sites:
  zixip deploy [dir] --site <slug>  Publishes a folder at https://<slug>.zixip.app
        [--name <name>] [--spa] [--private|--public] [--gtm <id>|off] [--note <text>]
        [--skip-unsupported]
      The folder must hold index.html (else its dist, out or build folder is used). Creates
      the site if the workspace has none with that slug; only changed files are uploaded.
  zixip sites                       Lists the sites
  zixip sites versions <slug>       A site's versions, newest first
  zixip sites rollback <slug> [<n>] Serves version n again (default: the one before)
  zixip sites visibility <slug> public|private

Links and QR codes:
  zixip links                       Lists the links
  zixip links create <url> [--name <name>]
  zixip links set <link> <url>      Changes where a link goes (by id, code or name)
  zixip qr <link> [--png] [-o <file>]
      The link's QR code in its saved design: SVG (default, drawn here) or PNG. Without -o,
      writes <code>.svg / <code>.png.

Pages:
  zixip pages                       Lists the pages with their short addresses
  zixip pages get <id|slug>         One page: its short addresses and blocks

Contacts:
  zixip contacts [--q <text>] [--limit <n>]
  zixip contacts add --email <email> [--name <name>] [--phone <phone>] [--company <c>]
        [--tag <tag>]

Inventory and orders:
  zixip products                    Lists products (SKU, name, price, stock)
  zixip products import <file.csv> [--dry-run] [--no-images]
  zixip products export [file.csv]
  zixip products stock <sku> <+n|-n|=n> [--note <text>]
  zixip orders [--status new|confirmed|paid|cancelled]
  zixip orders confirm|paid|cancel|reopen <number>

Webhooks:
  zixip webhooks                    Lists the endpoints
  zixip webhooks test <id>          Sends a webhook.test event

Every command takes:
  --api-key <key>    The key to use (else ZIXIP_API_KEY, else the saved one)
  --base-url <url>   The API, e.g. http://localhost:3000/api (else ZIXIP_BASE_URL)
  --json             Print the API's answer as JSON
  -h, --help         This help
  -v, --version      The version
`;

// ── Arguments ───────────────────────────────────────────────────────────────────────────────────

interface Parsed {
  positional: string[];
  flags: Map<string, string | true>;
}

class UsageError extends Error {}

/** Flags every command takes: those with a value, and switches. */
const GLOBAL_VALUES = ['api-key', 'base-url'];
const GLOBAL_SWITCHES = ['json', 'help', 'version'];
const SHORT: Record<string, string> = { h: 'help', v: 'version', o: 'out' };

interface CommandSpec {
  values?: readonly string[];
  switches?: readonly string[];
  /** Flags that may be given more than once (their values are joined by commas). */
  repeat?: readonly string[];
  run: (args: Parsed, ctx: Context) => Promise<void>;
}

function parse(argv: readonly string[], spec: CommandSpec | undefined): Parsed {
  const values = new Set([...GLOBAL_VALUES, ...(spec?.values ?? [])]);
  const switches = new Set([...GLOBAL_SWITCHES, ...(spec?.switches ?? [])]);
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--') {
      positional.push(...argv.slice(i + 1));
      break;
    }
    const short = /^-([a-z])$/.exec(arg)?.[1];
    if (!arg.startsWith('--') && !short) {
      positional.push(arg);
      continue;
    }
    const raw = short ? (SHORT[short] ?? short) : arg.slice(2);
    const eq = raw.indexOf('=');
    const name = eq < 0 ? raw : raw.slice(0, eq);
    const inline = eq < 0 ? undefined : raw.slice(eq + 1);
    if (values.has(name)) {
      const value = inline ?? argv[++i];
      if (value === undefined || value.startsWith('-')) {
        throw new UsageError(`--${name} needs a value`);
      }
      const before = flags.get(name);
      flags.set(
        name,
        spec?.repeat?.includes(name) && typeof before === 'string' ? `${before},${value}` : value,
      );
    } else if (switches.has(name) && inline === undefined) {
      flags.set(name, true);
    } else {
      throw new UsageError(`Unknown option ${arg}. Run zixip --help`);
    }
  }
  return { positional, flags };
}

const flag = (args: Parsed, name: string): string | undefined => {
  const value = args.flags.get(name);
  return typeof value === 'string' ? value : undefined;
};

// ── Context: output, config, the client ──────────────────────────────────────────────────────────

export interface CliDeps {
  /** Environment variables (default `process.env`). */
  env?: Record<string, string | undefined>;
  /** Where `login` keeps the key (default `~/.config/zixip/config.json`). */
  configFile?: string;
  fetch?: FetchLike;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  /** Reads the key for `login --key` when no flag gives it. */
  prompt?: (question: string) => Promise<string>;
  /** Opens the browser for `login` (default: the system's browser). */
  openUrl?: (url: string) => void;
}

interface Context {
  env: Record<string, string | undefined>;
  configFile: string;
  out: (text: string) => void;
  err: (text: string) => void;
  json: boolean;
  client(): Promise<Zixip>;
  prompt: (question: string) => Promise<string>;
  openUrl: (url: string) => void;
  fetch: FetchLike | undefined;
  args: Parsed;
}

interface Config {
  apiKey?: string;
  baseUrl?: string;
  /** A browser sign-in: tokens for the REST API, refreshed as they expire. */
  signIn?: SignInTokens;
}

const DEFAULT_BASE_URL = 'https://app.zixip.com/api';

async function writeConfig(file: string, config: Config): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  await chmod(file, 0o600).catch(() => {});
}

function defaultConfigFile(env: Record<string, string | undefined>): string {
  const base =
    env.XDG_CONFIG_HOME ||
    (process.platform === 'win32' && env.APPDATA ? env.APPDATA : join(homedir(), '.config'));
  return join(base, 'zixip', 'config.json');
}

async function readConfig(file: string): Promise<Config> {
  try {
    const data: unknown = JSON.parse(await readFile(file, 'utf8'));
    return typeof data === 'object' && data !== null ? (data as Config) : {};
  } catch {
    return {};
  }
}

/** Reads a line without echoing it (a key shouldn't stay on screen). */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    // oxlint-disable-next-line no-underscore-dangle -- readline's hook for what it echoes
    const muted = rl as unknown as { _writeToOutput: (s: string) => void };
    process.stdout.write(question);
    // oxlint-disable-next-line no-underscore-dangle -- see above
    muted._writeToOutput = () => {};
    rl.question('', (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

const KEY_HINT = 'Create one in the Zixip app: Integrations → AI apps and API keys.';

// ── Output helpers ───────────────────────────────────────────────────────────────────────────────

function table(ctx: Context, head: string[], rows: string[][]) {
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (cells: string[]) =>
    `${cells.map((c, i) => (i === cells.length - 1 ? c : c.padEnd(widths[i]!))).join('  ')}\n`;
  ctx.out(line(head));
  for (const row of rows) ctx.out(line(row));
}

const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

const kb = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;

/** With --json, the answer as JSON and nothing else; otherwise the readable form. */
function print(ctx: Context, data: unknown, human: () => void) {
  if (ctx.json) ctx.out(`${JSON.stringify(data, null, 2)}\n`);
  else human();
}

// ── Account ──────────────────────────────────────────────────────────────────────────────────────

async function login(args: Parsed, ctx: Context) {
  const baseUrl = flag(args, 'base-url') ?? ctx.env.ZIXIP_BASE_URL?.trim();
  const withKey = flag(args, 'api-key') ?? (args.flags.has('key') ? '' : undefined);
  if (withKey === undefined) {
    // Through the browser, like Claude Code and Cursor: no key to make or paste.
    const signIn = await browserSignIn({
      baseUrl: baseUrl ?? DEFAULT_BASE_URL,
      fetch: ctx.fetch ?? ((input, init) => fetch(input, init)),
      openUrl: ctx.openUrl,
      out: ctx.json ? () => {} : ctx.out,
    });
    const me = await new Zixip({
      apiKey: signIn.access,
      ...(baseUrl ? { baseUrl } : {}),
      ...fetchOf(ctx),
    }).whoami();
    await writeConfig(ctx.configFile, { signIn, ...(baseUrl ? { baseUrl } : {}) });
    print(ctx, { key: me.key, org: me.org, configFile: ctx.configFile }, () => {
      ctx.out(`Signed in to ${me.org.name} (${me.key.access}). Saved in ${ctx.configFile}\n`);
    });
    return;
  }
  let apiKey = withKey || ctx.env.ZIXIP_API_KEY?.trim();
  if (!apiKey) apiKey = await ctx.prompt(`API key (${KEY_HINT}) `);
  if (!apiKey) throw new UsageError(`No key given. ${KEY_HINT}`);
  if (!/^(zx|ut)_(live|test)_/.test(apiKey)) {
    throw new UsageError(
      apiKey.startsWith('zx_pub_')
        ? 'That is a publishable key (it can only add leads from a website). Use a secret key.'
        : `That doesn't look like a Zixip API key (zx_live_…). ${KEY_HINT}`,
    );
  }
  const zixip = new Zixip({ apiKey, ...(baseUrl ? { baseUrl } : {}), ...fetchOf(ctx) });
  const me = await zixip.whoami();
  await writeConfig(ctx.configFile, { apiKey, ...(baseUrl ? { baseUrl } : {}) });
  print(ctx, { key: me.key, org: me.org, configFile: ctx.configFile }, () => {
    ctx.out(`Signed in to ${me.org.name} with the key "${me.key.name}" (${me.key.access}).\n`);
    ctx.out(`Saved in ${ctx.configFile}\n`);
  });
}

async function logout(_args: Parsed, ctx: Context) {
  const saved = await readConfig(ctx.configFile);
  if (saved.signIn) {
    await revokeSignIn(
      saved.baseUrl ?? DEFAULT_BASE_URL,
      ctx.fetch ?? ((input, init) => fetch(input, init)),
      saved.signIn.refresh,
    );
  }
  await rm(ctx.configFile, { force: true });
  print(ctx, { configFile: ctx.configFile, removed: true }, () =>
    ctx.out(`Signed out on this computer (${ctx.configFile}).\n`),
  );
}

async function whoami(_args: Parsed, ctx: Context) {
  const zixip = await ctx.client();
  const me = await zixip.whoami();
  let usage: Awaited<ReturnType<Zixip['usage']>> | null = null;
  let noApi = false;
  try {
    usage = await zixip.usage();
  } catch (error) {
    if (!(error instanceof EntitlementError)) throw error;
    noApi = true;
  }
  print(ctx, { ...me, usage }, () => {
    ctx.out(`Workspace  ${me.org.name} (${me.org.handle})\n`);
    ctx.out(`Key        ${me.key.name}, ${me.key.access} (${me.key.prefix}…)\n`);
    if (noApi) {
      ctx.out(`\n${API_PLAN_ONLY}\n`);
      return;
    }
    if (!usage) return;
    ctx.out(`Plan       ${usage.plan.name}\n\n`);
    const rows = Object.entries(usage.usage)
      .filter(([, u]) => u.limit !== 0)
      .map(([name, u]) => [
        name.replaceAll('_', ' '),
        String(u.used),
        u.limit === null ? 'no limit' : String(u.limit),
      ]);
    table(ctx, ['USAGE', 'USED', 'LIMIT'], rows);
    if (usage.near_limit.length) ctx.out(`\nNear the limit: ${usage.near_limit.join(', ')}\n`);
  });
}

// ── Sites ────────────────────────────────────────────────────────────────────────────────────────

const STATE_NOTE: Partial<Record<Site['state'], string>> = {
  in_review:
    'This version is held for review (it has password or card fields, or a brand in its address). Visitors see it as paused until staff approve it.',
  blocked: 'This version was blocked. Publish another one.',
  archived: 'The site is archived.',
  preview:
    "Your plan can't publish sites yet, so only you can see it, through a private preview link. Upgrade to Starter to put it live.",
};

async function deploy(args: Parsed, ctx: Context) {
  const site = flag(args, 'site');
  if (!site) throw new UsageError('Pass --site <slug>');
  const name = flag(args, 'name');
  const note = flag(args, 'note');
  const gtm = flag(args, 'gtm');
  const zixip = await ctx.client();
  const found = await findSiteDir(args.positional[1] ?? '.');
  const dir = found.dir;
  if (!ctx.json) {
    if (found.detected) ctx.out(`Found the site in ${dir}\n`);
    ctx.out(`Deploying ${dir} to ${site}…\n`);
  }
  // Private wins over public when both are given. Visibility is set before any file goes up, so
  // a private site's files are never served to everyone, not even for a moment.
  const visibility = args.flags.has('private')
    ? ('private' as const)
    : args.flags.has('public')
      ? ('public' as const)
      : undefined;
  const result = await deployDir(zixip, dir, {
    site,
    ...(name ? { name } : {}),
    ...(note ? { note } : {}),
    ...(args.flags.has('spa') ? { spa: true } : {}),
    ...(visibility ? { visibility } : {}),
    skipUnsupported: args.flags.has('skip-unsupported'),
  });
  let live: SiteDetail = result.site;
  let gtmNote = '';
  if (gtm !== undefined) {
    try {
      live = await zixip.sites.update(live.id, { gtmId: gtm === 'off' ? null : gtm });
      gtmNote = live.gtmId
        ? `Google Tag Manager: ${live.gtmId}\n`
        : 'Google Tag Manager removed.\n';
    } catch (error) {
      if (!(error instanceof ZixipError)) throw error;
      gtmNote = `Google Tag Manager not set: ${error.message}\n`;
    }
  }
  print(ctx, { ...result, site: live }, () => {
    if (visibility) {
      ctx.out(
        visibility === 'private'
          ? 'Private: only signed-in members of the workspace can open it.\n'
          : 'Public: anyone with the address can open it.\n',
      );
    }
    for (const path of result.skipped) ctx.out(`  skipped ${path}\n`);
    const { deploy: version } = result;
    ctx.out(
      `${result.created ? 'Created the site. ' : ''}Version ${version.versionNo}: ${version.files} files, ${kb(version.bytes)} (${result.uploaded} uploaded).\n`,
    );
    ctx.out(gtmNote);
    if (result.warnings.length > 0) {
      ctx.out(`\n${result.warnings.length} thing(s) may not work on the live site:\n`);
      for (const w of result.warnings.slice(0, 20)) ctx.out(`  ${w.path}: ${w.message}\n`);
      if (result.warnings.length > 20) ctx.out(`  …and ${result.warnings.length - 20} more\n`);
      ctx.out('\n');
    }
    const held = STATE_NOTE[live.state];
    if (held) ctx.out(`${held}\n`);
    if (result.preview) {
      // A Free preview or a private site: its address alone shows a sign-in or "not available".
      ctx.out(
        live.visibility === 'private'
          ? `\nPrivate. Members open it at ${result.preview.url}\n`
          : `\nPreview (until ${result.preview.expiresAt.slice(0, 16).replace('T', ' ')} UTC): ${result.preview.url}\n`,
      );
      ctx.out(`Address once it's live: ${result.url}\n`);
    } else {
      ctx.out(`\nLive at ${result.url}\n`);
      for (const domain of live.domains) {
        if (domain.status === 'active') ctx.out(`        ${domain.url}\n`);
      }
    }
  });
}

async function siteBySlug(zixip: Zixip, slug: string | undefined): Promise<SiteDetail> {
  if (!slug) throw new UsageError('Pass the site: its slug (zixip sites lists them)');
  const { sites: all } = await zixip.sites.list();
  const site = all.find((s) => s.slug === slug.toLowerCase() || s.id === slug);
  if (!site) throw new UsageError(`No site "${slug}" in this workspace (zixip sites lists them)`);
  return zixip.sites.get(site.id);
}

async function sites(args: Parsed, ctx: Context) {
  const zixip = await ctx.client();
  const sub = args.positional[1] ?? 'list';
  if (sub === 'list') {
    const list = await zixip.sites.list();
    print(ctx, list, () => {
      if (list.sites.length === 0) {
        ctx.out(`No sites yet (the plan allows ${list.max}). zixip deploy <dir> --site <slug>\n`);
        return;
      }
      table(
        ctx,
        ['SLUG', 'STATE', 'VISIBILITY', 'VERSION', 'VIEWS 30D', 'URL'],
        list.sites.map((s) => [
          s.slug,
          s.state,
          s.visibility,
          s.published ? `v${s.published.versionNo}` : '-',
          String(s.views30d),
          s.url,
        ]),
      );
      ctx.out(`\n${list.sites.length} of ${list.max} sites\n`);
    });
  } else if (sub === 'versions') {
    const site = await siteBySlug(zixip, args.positional[2]);
    print(ctx, site.versions, () => {
      const current = site.published?.versionNo;
      table(
        ctx,
        ['VERSION', 'DATE', 'FILES', 'SIZE', 'CHECK', 'NOTE'],
        site.versions.map((v) => [
          `v${v.versionNo}${v.versionNo === current ? ' (live)' : ''}`,
          v.createdAt.slice(0, 16).replace('T', ' '),
          String(v.fileCount),
          kb(v.totalBytes),
          v.safety,
          cut(v.note, 40),
        ]),
      );
    });
  } else if (sub === 'rollback') {
    const site = await siteBySlug(zixip, args.positional[2]);
    const current = site.published?.versionNo;
    const wanted = args.positional[3];
    let versionNo: number;
    if (wanted !== undefined) {
      if (!/^v?\d+$/.test(wanted)) throw new UsageError('zixip sites rollback <slug> [<version>]');
      versionNo = Number(wanted.replace('v', ''));
    } else {
      const earlier = site.versions
        .filter((v) => current === undefined || v.versionNo < current)
        .filter((v) => v.safety !== 'blocked')
        .sort((a, b) => b.versionNo - a.versionNo)[0];
      if (!earlier) throw new UsageError(`${site.slug} has no earlier version to go back to`);
      versionNo = earlier.versionNo;
    }
    const after = await zixip.sites.publishVersion(site.id, versionNo);
    print(ctx, after, () =>
      ctx.out(`${after.slug} now serves version ${versionNo}: ${after.url}\n`),
    );
  } else if (sub === 'visibility') {
    const site = await siteBySlug(zixip, args.positional[2]);
    const value = args.positional[3];
    if (value !== 'public' && value !== 'private') {
      throw new UsageError('zixip sites visibility <slug> public|private');
    }
    const after = await zixip.sites.update(site.id, { visibility: value });
    print(ctx, after, () =>
      ctx.out(
        value === 'private'
          ? `${after.slug} is private: only signed-in members of the workspace can open it.\n`
          : `${after.slug} is public: ${after.url}\n`,
      ),
    );
  } else throw new UsageError(`Unknown: zixip sites ${sub}. Run zixip --help`);
}

// ── Links and QR codes ───────────────────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A link by its id, code (AB12CD) or name (cafe, or zixip.to/cafe). */
async function findLink(zixip: Zixip, ref: string | undefined): Promise<Link> {
  if (!ref) throw new UsageError('Pass the link: its id, code or name (zixip links lists them)');
  if (UUID.test(ref)) return zixip.links.get(ref);
  const key = ref
    .replace(/^https?:\/\//, '')
    .split('/')
    .slice(-1)[0]!
    .toLowerCase();
  const all = await zixip.links.list();
  const link = all.find((l) => l.entryPoints.some((e) => e.key.toLowerCase() === key));
  if (!link)
    throw new UsageError(`No link with the code or name "${ref}" (zixip links lists them)`);
  return link;
}

/** The address people get for a link: its first active code or name. */
function shortAddress(link: Link): string {
  const entry =
    link.entryPoints.find((e) => e.status === 'active' && e.kind === 'slug') ??
    link.entryPoints.find((e) => e.status === 'active');
  return entry ? `${entry.host}/${entry.key}` : '-';
}

function urlTarget(url: string | undefined) {
  if (!url) throw new UsageError('Pass the destination: an https:// address');
  const full = /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
  return { type: 'url' as const, url: full };
}

const describeTarget = (target: Link['target']): string =>
  !target ? '-' : 'url' in target ? String(target.url) : target.type;

async function links(args: Parsed, ctx: Context) {
  const zixip = await ctx.client();
  const sub = args.positional[1] ?? 'list';
  if (sub === 'list') {
    const all = await zixip.links.list();
    print(ctx, all, () => {
      if (all.length === 0) {
        ctx.out('No links yet. zixip links create <url> --name <name>\n');
        return;
      }
      table(
        ctx,
        ['ADDRESS', 'NAME', 'QR', 'STATUS', 'GOES TO'],
        all.map((l) => [
          shortAddress(l),
          cut(l.name, 30),
          l.qr ? 'yes' : '-',
          l.status,
          cut(describeTarget(l.target), 50),
        ]),
      );
    });
  } else if (sub === 'create') {
    const target = urlTarget(args.positional[2]);
    const name = flag(args, 'name') ?? new URL(target.url).hostname;
    const link = await zixip.links.create({ name, target });
    print(ctx, link, () => ctx.out(`${link.host}/${link.code} → ${target.url}\n`));
  } else if (sub === 'set') {
    const link = await findLink(zixip, args.positional[2]);
    const target = urlTarget(args.positional[3]);
    const after = await zixip.links.setTarget(link.id, target);
    print(ctx, after, () => ctx.out(`${shortAddress(link)} now goes to ${target.url}\n`));
  } else throw new UsageError(`Unknown: zixip links ${sub}. Run zixip --help`);
}

async function qr(args: Parsed, ctx: Context) {
  const zixip = await ctx.client();
  const link = await findLink(zixip, args.positional[1]);
  const png = args.flags.has('png');
  const code = link.entryPoints.find((e) => e.kind === 'code' && e.status === 'active')?.key;
  if (!code || !link.qr) {
    throw new UsageError(
      `This link has no QR code yet. Turn it on in the app, or with the SDK: links.enableQr()`,
    );
  }
  const file = flag(args, 'out') ?? `${code}.${png ? 'png' : 'svg'}`;
  const data = png ? await zixip.links.qrPng(link.id) : await zixip.links.qrSvg(link.id);
  await writeFile(file, data);
  print(ctx, { file, code, ...(png ? { url: zixip.links.qrPngUrl(code) } : {}) }, () => {
    ctx.out(`Wrote ${file}\n`);
    if (png) ctx.out(`Public address: ${zixip.links.qrPngUrl(code)}\n`);
  });
}

// ── Pages ────────────────────────────────────────────────────────────────────────────────────────

async function pages(args: Parsed, ctx: Context) {
  const zixip = await ctx.client();
  const sub = args.positional[1] ?? 'list';
  if (sub === 'list') {
    const list = await zixip.pages.list();
    print(ctx, list, () => {
      if (list.pages.length === 0) {
        ctx.out('No pages yet. Create one in the app or with your AI.\n');
        return;
      }
      table(
        ctx,
        ['ID', 'TITLE', 'KIND', 'STATUS', 'ADDRESS'],
        list.pages.map((p) => [p.id, cut(p.title, 30), p.kind, p.status, p.share[0] ?? '-']),
      );
      ctx.out(`\n${list.pages.length} of ${list.max} pages\n`);
    });
  } else if (sub === 'get') {
    const ref = args.positional[2];
    if (!ref) throw new UsageError('zixip pages get <id|slug>');
    const id = UUID.test(ref)
      ? ref
      : (await zixip.pages.list()).pages.find((p) => p.slug === ref.toLowerCase())?.id;
    if (!id) throw new UsageError(`No page "${ref}" (zixip pages lists them)`);
    const page = await zixip.pages.get(id);
    print(ctx, page, () => {
      ctx.out(`${page.title} (${page.kind}, ${page.status}, version ${page.versionNo ?? '-'})\n`);
      ctx.out(
        page.share.length
          ? `Share: ${page.share.join('  ')}\n`
          : 'No short address yet: point a link at it (zixip links create).\n',
      );
      ctx.out(`\nBlocks:\n`);
      for (const b of page.doc.blocks) {
        ctx.out(`  ${b.id}  ${b.type}${b.hidden ? ' (hidden)' : ''}\n`);
      }
    });
  } else throw new UsageError(`Unknown: zixip pages ${sub}. Run zixip --help`);
}

// ── Contacts ─────────────────────────────────────────────────────────────────────────────────────

async function contacts(args: Parsed, ctx: Context) {
  const zixip = await ctx.client();
  const sub = args.positional[1] ?? 'list';
  if (sub === 'list') {
    const limitText = flag(args, 'limit') ?? '50';
    if (!/^\d+$/.test(limitText)) throw new UsageError('--limit takes a number');
    const q = flag(args, 'q');
    const list = await zixip.contacts.list(q ? { q } : {}).toArray({ limit: Number(limitText) });
    print(ctx, list, () => {
      if (list.length === 0) {
        ctx.out(q ? `No contacts match "${q}".\n` : 'No contacts yet.\n');
        return;
      }
      table(
        ctx,
        ['NAME', 'EMAIL', 'PHONE', 'STAGE', 'LAST ACTIVITY'],
        list.map((c) => [
          cut(c.name || '-', 28),
          c.email ?? '-',
          c.phone ?? '-',
          c.stage,
          c.lastActivityAt.slice(0, 10),
        ]),
      );
    });
  } else if (sub === 'add') {
    const email = flag(args, 'email');
    const phone = flag(args, 'phone');
    if (!email && !phone) throw new UsageError('Pass --email or --phone');
    const tags = flag(args, 'tag')?.split(',').filter(Boolean);
    const created = await zixip.contacts.create({
      ...(email ? { email } : {}),
      ...(phone ? { phone } : {}),
      ...(flag(args, 'name') ? { name: flag(args, 'name')! } : {}),
      ...(flag(args, 'company') ? { company: flag(args, 'company')! } : {}),
      ...(tags?.length ? { tags } : {}),
    });
    print(ctx, created, () => ctx.out(`Added ${email ?? phone} (${created.id})\n`));
  } else throw new UsageError(`Unknown: zixip contacts ${sub}. Run zixip --help`);
}

// ── Webhooks ─────────────────────────────────────────────────────────────────────────────────────

async function webhooks(args: Parsed, ctx: Context) {
  const zixip = await ctx.client();
  const sub = args.positional[1] ?? 'list';
  if (sub === 'list') {
    const list = await zixip.webhooks.list();
    // The signing secret stays out of the table (and of --json: read it in the app or the SDK).
    const safe = list.webhooks.map(({ secret: _secret, ...rest }) => rest);
    print(ctx, { ...list, webhooks: safe }, () => {
      if (!list.enabled) {
        ctx.out("This workspace's plan doesn't include webhooks.\n");
        return;
      }
      if (list.webhooks.length === 0) {
        ctx.out('No webhooks yet. Add one in the app or with the SDK (webhooks.create).\n');
        return;
      }
      table(
        ctx,
        ['ID', 'URL', 'ON', 'EVENTS', 'LAST DELIVERY'],
        list.webhooks.map((w) => [
          w.id,
          cut(w.url, 40),
          w.enabled ? 'yes' : (w.disabledReason ?? 'no'),
          w.events.join(','),
          w.lastDelivery ? `${w.lastDelivery.status} ${w.lastDelivery.at.slice(0, 16)}` : '-',
        ]),
      );
    });
  } else if (sub === 'test') {
    const id = args.positional[2];
    if (!id) throw new UsageError('zixip webhooks test <id> (zixip webhooks lists them)');
    const sent = await zixip.webhooks.test(id);
    print(ctx, sent, () => ctx.out('Sent a webhook.test event. It shows in the deliveries.\n'));
  } else throw new UsageError(`Unknown: zixip webhooks ${sub}. Run zixip --help`);
}

// ── Inventory and orders ─────────────────────────────────────────────────────────────────────────

async function products(args: Parsed, ctx: Context) {
  const zixip = await ctx.client();
  const sub = args.positional[1] ?? 'list';
  if (sub === 'list') {
    const page = await zixip.products.list({ limit: 200 });
    const all = page.hasMore ? await zixip.products.list({ limit: 200 }).toArray() : page.data;
    print(ctx, all, () => {
      if (all.length === 0) {
        ctx.out('No products yet. zixip products import <file.csv>\n');
        return;
      }
      table(
        ctx,
        ['SKU', 'NAME', 'PRICE', 'STOCK', 'STATUS'],
        all.map((p) => [
          p.sku ?? '-',
          cut(p.name, 40),
          p.priceText || '-',
          p.trackStock ? String(p.stock) : '-',
          p.available ? p.status : p.status === 'active' ? 'sold out' : p.status,
        ]),
      );
      ctx.out(`\n${page.used} of ${page.max} products\n`);
    });
  } else if (sub === 'import') {
    const file = args.positional[2];
    if (!file) throw new UsageError('Pass the CSV file: zixip products import stock.csv');
    const csv = await readFile(file, 'utf8');
    const result = await zixip.products.importCsv(csv, { dryRun: args.flags.has('dry-run') });
    if ('dryRun' in result) {
      print(ctx, result, () =>
        ctx.out(`${result.rows.length} products read; nothing imported (--dry-run).\n`),
      );
      return;
    }
    if (!ctx.json) ctx.out(`${result.created} added, ${result.updated} updated.\n`);
    if (result.images.length > 0 && !args.flags.has('no-images')) {
      const pics = await zixip.products.importImages(result.images, {
        onProgress: (done, total) => {
          if (!ctx.json) ctx.out(`\rPictures: ${done} of ${total}`);
        },
      });
      print(ctx, { ...result, pictures: pics }, () =>
        ctx.out(
          `\n${pics.added} pictures added${pics.failed.length ? `, ${pics.failed.length} couldn't be downloaded` : ''}${pics.left.length ? `, ${pics.left.length} left for later (hourly limit): run the import again in an hour` : ''}.\n`,
        ),
      );
    } else if (ctx.json) print(ctx, result, () => {});
  } else if (sub === 'export') {
    const csv = await zixip.products.exportCsv();
    const file = args.positional[2];
    if (file) {
      await writeFile(file, csv);
      ctx.out(`Wrote ${file}\n`);
    } else ctx.out(csv);
  } else if (sub === 'stock') {
    const [sku, move] = args.positional.slice(2);
    const m = /^([+=-])(\d+)$/.exec(move ?? '');
    if (!sku || !m) throw new UsageError('zixip products stock <sku> <+n|-n|=n>');
    const all = await zixip.products.list({ q: sku, limit: 200 }).toArray();
    const product = all.find((p) => p.sku?.toLowerCase() === sku.toLowerCase());
    if (!product) throw new UsageError(`No product with SKU ${sku}`);
    const n = Number(m[2]);
    const reason = flag(args, 'note');
    const updated =
      m[1] === '='
        ? await zixip.products.stock.set(product.id, n, reason)
        : await zixip.products.stock.add(product.id, m[1] === '+' ? n : -n, reason);
    print(ctx, updated, () => ctx.out(`${updated.name}: ${updated.stock} in stock\n`));
  } else throw new UsageError(`Unknown: zixip products ${sub}. Run zixip --help`);
}

const ORDER_MOVES = {
  confirm: 'confirmed',
  paid: 'paid',
  cancel: 'cancelled',
  reopen: 'new',
} as const;

const isOrderMove = (sub: string): sub is keyof typeof ORDER_MOVES =>
  Object.hasOwn(ORDER_MOVES, sub);

const ORDER_STATUSES = ['new', 'confirmed', 'paid', 'cancelled'] as const;

async function orders(args: Parsed, ctx: Context) {
  const zixip = await ctx.client();
  const sub = args.positional[1] ?? 'list';
  if (sub === 'list') {
    const status = flag(args, 'status');
    const known = ORDER_STATUSES.find((s) => s === status);
    if (status !== undefined && !known) {
      throw new UsageError(`--status is one of ${ORDER_STATUSES.join(', ')}`);
    }
    const page = await zixip.orders.list({ limit: 50, ...(known ? { status: known } : {}) });
    print(ctx, page.data, () => {
      if (page.data.length === 0) {
        ctx.out('No orders yet. Add a shop block to your page to take orders.\n');
        return;
      }
      table(
        ctx,
        ['#', 'DATE', 'CUSTOMER', 'ITEMS', 'TOTAL', 'STATUS'],
        page.data.map((o) => [
          String(o.number),
          o.createdAt.slice(0, 16).replace('T', ' '),
          o.customer.name || o.customer.phone || '-',
          cut(o.items.map((i) => `${i.qty}× ${i.name}`).join(', '), 40),
          o.totalText,
          o.status,
        ]),
      );
    });
  } else if (isOrderMove(sub)) {
    const n = args.positional[2];
    if (!n || !/^#?\d+$/.test(n)) throw new UsageError(`zixip orders ${sub} <number>`);
    const number = Number(n.replace('#', ''));
    const found = (await zixip.orders.list({ q: String(number), limit: 10 })).data.find(
      (o) => o.number === number,
    );
    if (!found) throw new UsageError(`No order #${number}`);
    const moved = await zixip.orders.setStatus(found.id, ORDER_MOVES[sub]);
    print(ctx, moved, () => ctx.out(`Order #${moved.number}: ${moved.status}\n`));
  } else throw new UsageError(`Unknown: zixip orders ${sub}. Run zixip --help`);
}

// ── Commands and errors ──────────────────────────────────────────────────────────────────────────

const COMMANDS: Record<string, CommandSpec> = {
  login: { switches: ['key'], run: login },
  logout: { run: logout },
  whoami: { run: whoami },
  deploy: {
    values: ['site', 'name', 'note', 'gtm'],
    switches: ['spa', 'private', 'public', 'skip-unsupported'],
    run: deploy,
  },
  sites: { run: sites },
  links: { values: ['name'], run: links },
  qr: { values: ['out'], switches: ['png'], run: qr },
  pages: { run: pages },
  contacts: {
    values: ['q', 'limit', 'email', 'name', 'phone', 'company', 'tag'],
    repeat: ['tag'],
    run: contacts,
  },
  products: { values: ['note'], switches: ['dry-run', 'no-images'], run: products },
  orders: { values: ['status'], run: orders },
  webhooks: { run: webhooks },
};

const API_PLAN_ONLY =
  "This workspace's plan doesn't include the API with a key (REST, the SDK and this CLI). See Settings → Plan in the Zixip app, or write to support@zixip.com. (Every plan includes the MCP server, for AI apps like ChatGPT and Claude.)";

/** One line for an API refusal, in words a person can act on. */
function explain(error: ZixipError): string {
  if (error instanceof EntitlementError && error.entitlement === 'api.enabled')
    return API_PLAN_ONLY;
  switch (error.code) {
    case 'unauthenticated':
    case 'invalid_api_key':
      return `The API key was refused (revoked, expired or mistyped). ${KEY_HINT} Then: zixip login`;
    case 'forbidden':
      return `This key can't do that${error.reason ? ` (${error.reason})` : ''}: a read key only looks; changes need a write key.`;
    case 'connection_error':
    case 'timeout':
      return `${error.message}. Check your connection and try again.`;
    default:
      return error.message;
  }
}

function fetchOf(ctx: Pick<Context, 'fetch'>): { fetch?: FetchLike } {
  return ctx.fetch ? { fetch: ctx.fetch } : {};
}

/** The first word that isn't an option or a global option's value. */
function commandOf(argv: readonly string[]): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (GLOBAL_VALUES.some((name) => arg === `--${name}`)) i++;
    else if (!arg.startsWith('-')) return arg;
  }
  return undefined;
}

/** Runs the CLI with `argv` (without `node` and the script); resolves to the exit code. */
export async function main(argv: readonly string[], deps: CliDeps = {}): Promise<number> {
  const env = deps.env ?? process.env;
  const out = deps.stdout ?? ((text: string) => void process.stdout.write(text));
  const err = deps.stderr ?? ((text: string) => void process.stderr.write(text));
  try {
    const command = commandOf(argv);
    const spec = command === undefined ? undefined : COMMANDS[command];
    const args = parse(argv, spec);
    if (args.flags.has('version')) {
      out(`${VERSION}\n`);
      return 0;
    }
    if (args.flags.has('help') || !command || command === 'help') {
      out(HELP);
      return command || args.flags.has('help') ? 0 : 2;
    }
    if (!spec) throw new UsageError(`Unknown command: ${command}. Run zixip --help`);
    const configFile = deps.configFile ?? defaultConfigFile(env);
    const ctx: Context = {
      env,
      configFile,
      out,
      err,
      json: args.flags.has('json'),
      fetch: deps.fetch,
      args,
      prompt:
        deps.prompt ??
        ((q) =>
          process.stdin.isTTY ? promptHidden(q) : Promise.resolve(readFileSync(0, 'utf8').trim())),
      openUrl: deps.openUrl ?? ((url) => void openInBrowser(url)),
      async client() {
        const saved = await readConfig(configFile);
        const baseUrl = flag(args, 'base-url') ?? env.ZIXIP_BASE_URL?.trim() ?? saved.baseUrl;
        let apiKey = flag(args, 'api-key') ?? env.ZIXIP_API_KEY?.trim() ?? saved.apiKey;
        if (!apiKey && saved.signIn) {
          let signIn = saved.signIn;
          // A minute of margin: the access token mustn't run out halfway through a command.
          if (signIn.expiresAt - Date.now() < 60_000) {
            signIn = await refreshSignIn(
              baseUrl ?? DEFAULT_BASE_URL,
              deps.fetch ?? ((input, init) => fetch(input, init)),
              signIn.refresh,
            );
            await writeConfig(configFile, { ...saved, signIn });
          }
          apiKey = signIn.access;
        }
        if (!apiKey) throw new UsageError('Not signed in. Run zixip login (or set ZIXIP_API_KEY).');
        return new Zixip({ apiKey, ...(baseUrl ? { baseUrl } : {}), ...fetchOf(ctx) });
      },
    };
    await spec.run(args, ctx);
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      err(`${error.message}\n`);
      return 2;
    }
    if (error instanceof SignInError) {
      err(`${error.message}\n`);
      return 1;
    }
    if (error instanceof ZixipError) {
      err(`${explain(error)}\n`);
      const problems = error.detail('problems');
      if (problems) err(`${JSON.stringify(problems)}\n`);
      if (error.requestId) err(`(request ${error.requestId})\n`);
      return 1;
    }
    const nodeError = error as NodeJS.ErrnoException;
    if (nodeError?.code === 'ENOENT' && nodeError.path) {
      err(`No such file or folder: ${nodeError.path}\n`);
      return 2;
    }
    err(`${error instanceof Error ? error.message : String(error)}\n`);
    if (env.ZIXIP_DEBUG && error instanceof Error && error.stack) err(`${error.stack}\n`);
    return 1;
  }
}

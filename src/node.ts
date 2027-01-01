/// <reference types="node" />
/**
 * Node helpers (`@zixip/sdk/node`): deploy a folder as a hosted site. Uses `node:fs`, so it's its
 * own entry and never part of the browser build. Runs on Node 20+, Bun and Deno.
 *
 *   import { Zixip } from '@zixip/sdk';
 *   import { deployDir } from '@zixip/sdk/node';
 *
 *   const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });
 *   const { url } = await deployDir(zixip, './dist', { site: 'cafeluna', name: 'Café Luna' });
 *
 * The CLI does the same: `zixip deploy ./dist --site cafeluna`.
 */
import { createHash } from 'node:crypto';
import { access, readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import type { Zixip } from './client.ts';
import { ValidationError } from './errors.ts';
import { checkSiteFilename } from './site-files.ts';
import type { RequestOptions } from './http.ts';
import { SERVER_FILE, type SiteWarning, inspectSiteFiles } from './inspect.ts';
import {
  SITE_FILE_TYPES,
  SITE_LIMITS,
  type SiteDeployOptions,
  type SitePublishResult,
  type SiteVisibility,
  sitePath,
} from './resources/sites.ts';

export { inspectSiteFiles, type SiteWarning, type SiteWarningKind } from './inspect.ts';
export {
  decodeSiteText,
  strictScriptProblems,
  siteCredentialError,
  siteFileError,
  siteTarget,
  type StrictProblem,
} from './site-files.ts';

export interface ReadSiteDirOptions {
  /**
   * Leave out files of types a site can't serve (`README.md`, `.wasm`, ...) instead of failing.
   * They're listed in `skipped`.
   */
  skipUnsupported?: boolean;
  /** Leave out more paths (relative, `/`-separated). Hidden files and `node_modules` always are. */
  ignore?: (path: string) => boolean;
}

export interface SiteDirFiles {
  files: { path: string; content: Uint8Array }[];
  /** Files left out because a site can't serve their type (`skipUnsupported`). */
  skipped: string[];
  bytes: number;
}

export interface DeployDirOptions extends ReadSiteDirOptions, Omit<SiteDeployOptions, 'hash'> {
  /** The site's subdomain: deploys to the workspace's site with it, or creates one. */
  site: string;
  /** The site's name when it's created (default: the slug). */
  name?: string;
  /**
   * Who can open it. Set before the files go up (`sites.publish`), so a site turning private
   * never serves them to everyone. Omitted: a new site is public, an existing one keeps its own.
   */
  visibility?: SiteVisibility;
}

export interface DeployDirResult extends SitePublishResult {
  /** Files left out because a site can't serve their type (`skipUnsupported`). */
  skipped: string[];
  /** What will likely break on the hosted site (forms posting elsewhere, server calls…). */
  warnings: SiteWarning[];
}

const toPosix = (p: string) => p.split(sep).join('/');

/** SHA-256 with `node:crypto`. */
export function nodeSha256(bytes: Uint8Array): Promise<string> {
  return Promise.resolve(createHash('sha256').update(bytes).digest('hex'));
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

/** Where builds write a static site, in the order they're tried. */
export const BUILD_DIRS = [
  'dist',
  'out',
  'build',
  '_site',
  'dist/client',
  'build/client',
  '.output/public',
  'www',
  'site',
  'public',
] as const;

/**
 * The folder to deploy: `dir` when it has an `index.html`, else the first build folder under it
 * that has one (`dist`, `out`, `build`…; `public` only outside a package with a build step,
 * where it holds a template, not the site). Throws a `ValidationError` that says how to get a
 * static build when there's none.
 */
export async function findSiteDir(dir: string): Promise<{ dir: string; detected: boolean }> {
  if (await exists(join(dir, 'index.html'))) return { dir, detected: false };
  const pkg = await readFile(join(dir, 'package.json'), 'utf8').then(
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- package.json; only read as optional fields below
    (text) => JSON.parse(text) as { scripts?: Record<string, string> },
    () => null,
  );
  for (const candidate of BUILD_DIRS) {
    if (candidate === 'public' && pkg) continue;
    const full = join(dir, ...candidate.split('/'));
    if (await exists(join(full, 'index.html'))) return { dir: full, detected: true };
  }
  const has = (name: string) => exists(join(dir, name));
  const hint = (await has('wp-config.php'))
    ? ' This is a WordPress install: export a static copy (for example with the Simply Static plugin) and deploy that folder.'
    : (await Promise.all(['next.config.js', 'next.config.mjs', 'next.config.ts'].map(has))).some(
          Boolean,
        )
      ? " Next.js: set output: 'export' in next.config, run the build, then deploy out/."
      : pkg?.scripts?.build
        ? ' Run the build first (npm run build), then deploy the folder it writes.'
        : '';
  throw new ValidationError({
    code: 'invalid_input',
    message: `No index.html in ${dir} or its build folders (${BUILD_DIRS.join(', ')}).${hint}`,
  });
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/**
 * Reads every file under `dir` (hidden files and `node_modules` left out, symlinks not followed)
 * and checks it against the site limits: 200 files, 5 MB each, 25 MB in all, web file types,
 * an `index.html` at the root. Throws a `ValidationError` that names what to fix.
 */
export async function readSiteDir(
  dir: string,
  options: ReadSiteDirOptions = {},
): Promise<SiteDirFiles> {
  const found: string[] = [];
  const walk = async (current: string) => {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = join(current, entry.name);
      const rel = toPosix(relative(dir, full));
      if (options.ignore?.(rel)) continue;
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) found.push(rel);
    }
  };
  try {
    await walk(dir);
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      throw new ValidationError({ code: 'invalid_input', message: `No such folder: ${dir}` });
    }
    throw error;
  }
  found.sort();

  const skipped: string[] = [];
  const unsupported: string[] = [];
  const paths: string[] = [];
  for (const rel of found) {
    checkSiteFilename(rel);
    if (sitePath(rel)) paths.push(rel);
    else if (options.skipUnsupported) skipped.push(rel);
    else unsupported.push(rel);
  }
  if (unsupported.length > 0) {
    const server = unsupported.filter((p) => SERVER_FILE.test(p));
    const serverHint =
      server.length > 0
        ? ` ${server[0]} is server code, and a site is static files only: deploy a static export of the site (its built HTML), with forms marked data-zixip-form.`
        : '';
    throw new ValidationError({
      code: 'invalid_input',
      message: `${unsupported.length} file(s) a site can't serve: ${unsupported.slice(0, 10).join(', ')}${unsupported.length > 10 ? ', …' : ''}.${serverHint} Allowed types: ${Object.keys(SITE_FILE_TYPES).join(', ')}; paths use letters, digits, ".", "_" and "-". Remove them, or skip them (skipUnsupported / --skip-unsupported).`,
      details: { paths: unsupported },
    });
  }
  if (paths.length === 0) {
    throw new ValidationError({ code: 'invalid_input', message: `${dir} has no files to deploy` });
  }
  if (!paths.includes('index.html')) {
    throw new ValidationError({
      code: 'invalid_input',
      message: `${dir} has no index.html at its root: deploy the folder your build writes (often dist/ or out/)`,
    });
  }
  if (paths.length > SITE_LIMITS.files) {
    throw new ValidationError({
      code: 'invalid_input',
      message: `${paths.length} files; a site can have at most ${SITE_LIMITS.files}`,
      details: { files: paths.length, max: SITE_LIMITS.files },
    });
  }

  const files: SiteDirFiles['files'] = [];
  const tooBig: string[] = [];
  let bytes = 0;
  for (const rel of paths) {
    const content = new Uint8Array(await readFile(join(dir, ...rel.split('/'))));
    if (content.byteLength > SITE_LIMITS.fileBytes)
      tooBig.push(`${rel} (${mb(content.byteLength)})`);
    bytes += content.byteLength;
    files.push({ path: rel, content });
  }
  if (tooBig.length > 0) {
    throw new ValidationError({
      code: 'invalid_input',
      message: `A file can be at most 5 MB: ${tooBig.join(', ')}`,
      details: { paths: tooBig },
    });
  }
  if (bytes > SITE_LIMITS.versionBytes) {
    throw new ValidationError({
      code: 'invalid_input',
      message: `The folder holds ${mb(bytes)}; a version can hold at most 25 MB`,
      details: { bytes, max: SITE_LIMITS.versionBytes },
    });
  }
  return { files, skipped, bytes };
}

/**
 * Deploys a folder as the site `options.site` (created if the workspace has none with that
 * slug): reads and checks it, uploads only the files the workspace doesn't have, publishes.
 * @example
 * const { url, deploy } = await deployDir(zixip, 'dist', { site: 'cafeluna', spa: true });
 */
export async function deployDir(
  zixip: Zixip,
  dir: string,
  options: DeployDirOptions,
  requestOptions?: RequestOptions,
): Promise<DeployDirResult> {
  const { site, name, skipUnsupported, ignore, ...deploy } = options;
  if (!site) {
    throw new ValidationError({ code: 'invalid_input', message: 'Pass the site slug: { site }' });
  }
  const read = await readSiteDir(dir, {
    ...(skipUnsupported === undefined ? {} : { skipUnsupported }),
    ...(ignore ? { ignore } : {}),
  });
  const result = await zixip.sites.publish(
    { ...deploy, name: name ?? site, slug: site, files: read.files, hash: nodeSha256 },
    requestOptions,
  );
  const warnings = inspectSiteFiles(read.files, { access: !!deploy.access?.length });
  return { ...result, skipped: read.skipped, warnings };
}

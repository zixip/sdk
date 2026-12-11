/**
 * Hosted sites: your own HTML, CSS, JS and images, live at `https://{slug}.zixip.app` (or a
 * custom domain) with no server, database or DNS to set up. Every deploy is a new version; any
 * earlier one can be published again (rollback). Reading needs `page:read`, deploying and
 * changing `page:publish` (write keys have both), stats `analytics:read`.
 *
 * Files are content-addressed: `deploy()` hashes each file (SHA-256), asks which hashes the
 * workspace doesn't have yet, uploads only those, then publishes the manifest. Deploying the same
 * site again uploads only what changed.
 *
 * On a hosted site, our features work with zero config: `<form data-zixip-form>` + the script tag
 * + `Zixip.attachForms()` sends leads to the CRM (the site's own origin is its credential), views
 * are counted at the edge, and `Zixip.qrSvg()` draws QR codes.
 */
import { ValidationError } from '../errors.ts';
import { type RequestOptions, ownBytes, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';

/** What a site may hold. Checked by the API on every deploy; the SDK checks them first. */
export const SITE_LIMITS = {
  /** Files per version. */
  files: 200,
  /** Bytes per file (5 MB). */
  fileBytes: 5 * 1024 * 1024,
  /** Bytes per version (25 MB). */
  versionBytes: 25 * 1024 * 1024,
  /** Characters per path. */
  pathLength: 200,
} as const;

/** File extensions a site may serve, with the content type each is served as. */
export const SITE_FILE_TYPES: Readonly<Record<string, string>> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
};

const PATH_RE = /^(?:[A-Za-z0-9_][A-Za-z0-9._-]*\/)*[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/** Whether deploying these bytes at this path requires text content review. */
export function siteTextPath(filePath: string): boolean {
  const type = SITE_FILE_TYPES[filePath.split('.').at(-1)?.toLowerCase() ?? ''];
  return !!type && (type.includes('charset=utf-8') || type === 'image/svg+xml');
}

/**
 * A file's path as the site serves it (`assets/app.js`; a leading `./` or `/` is dropped), or
 * null when the API would refuse it: `..`, hidden files, characters other than letters, digits,
 * `.`, `_`, `-`, or a type a site can't serve (see {@link SITE_FILE_TYPES}).
 */
export function sitePath(raw: string): string | null {
  const clean = raw.replaceAll('\\', '/').replace(/^\.?\//, '');
  if (!clean || clean.length > SITE_LIMITS.pathLength || !PATH_RE.test(clean)) return null;
  if (clean.split('/').some((part) => part === '..' || part.startsWith('.'))) return null;
  const extension = clean.split('.').pop()?.toLowerCase() ?? '';
  return SITE_FILE_TYPES[extension] ? clean : null;
}

export interface SiteVersion {
  versionNo: number;
  fileCount: number;
  totalBytes: number;
  /**
   * The content checks' verdict: `pending` (outbound links still being scanned, served),
   * `clean`, `flagged` (password or card fields, or a brand in the address: held until staff
   * review it) or `blocked`.
   */
  safety: 'pending' | 'clean' | 'flagged' | 'blocked';
  /** Why it was flagged: `credential_field`, `card_field`, `impersonation`, ... */
  reasons: string[];
  /** Staff reviewed it (a reviewed flagged version is served). */
  reviewed: boolean;
  note: string;
  createdAt: IsoDateTime;
}

/**
 * What visitors get now. `preview`: the workspace's plan can't publish sites yet (Free), so the
 * site is served only through a private preview link (`sites.preview()`); it goes live as soon as
 * the workspace upgrades.
 */
export type SiteState = 'live' | 'preview' | 'empty' | 'archived' | 'in_review' | 'blocked';

/**
 * Who can open a site: `public` (everyone) or `private` (only signed-in members of the
 * workspace; anyone else is asked to sign in to Zixip).
 */
export type SiteVisibility = 'public' | 'private';

/**
 * An ordinary Free preview opens until `expiresAt`. For a workspace-private site, `url` is
 * its sign-in address. Each visitor needs their own workspace membership.
 */
export interface SitePreview {
  url: string;
  expiresAt: IsoDateTime;
}

export interface Site {
  id: string;
  name: string;
  /** The subdomain: the site lives at `url`. */
  slug: string;
  /** `https://{slug}.zixip.app`. */
  url: string;
  status: 'active' | 'archived';
  /** Unknown paths serve `index.html` (single-page apps) instead of a 404. */
  spa: boolean;
  /** `private`: only signed-in members of the workspace can open it. */
  visibility: SiteVisibility;
  /**
   * Google Tag Manager container loaded on every page (`GTM-XXXXXXX`), or `null`. With it, the
   * tags inside it (Google Analytics, Google Ads, Meta Pixel) can send data.
   */
  gtmId: string | null;
  state: SiteState;
  /** The version being served. */
  published: SiteVersion | null;
  /** Custom domains serving it (see `domains.setUse`). */
  domains: { id: string; hostname: string; status: string; url: string }[];
  /** Human views in the last 30 days. */
  views30d: number;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

/** A site with its version history (newest first, up to 50) and the served version's files. */
export interface SiteDetail extends Site {
  versions: SiteVersion[];
  files: { path: string; contentType: string; bytes: number }[];
}

export interface SiteList {
  sites: Site[];
  /** Sites the plan allows (`sites.max`). */
  max: number;
  /** Sites go live; false (Free) keeps them as private previews until the workspace upgrades. */
  canPublish: boolean;
  /** File storage the workspace uses (each distinct file once) and may use. */
  storage: { usedBytes: number; maxBytes: number };
  /** Where new sites are served: `{scheme}://{slug}.{domain}`. */
  address: { scheme: string; domain: string };
  /** The caller can deploy and change sites. */
  canWrite: boolean;
}

export interface SiteCreateInput {
  /** Up to 80 characters. */
  name: string;
  /** 3–48 lowercase letters, digits or dashes. From the name when omitted (numbered if taken). */
  slug?: string;
  /** Serve `index.html` for unknown paths (client-side routing). Default false. */
  spa?: boolean;
  /** Default `public`. `private` keeps it to signed-in members of the workspace. */
  visibility?: SiteVisibility;
}

export interface SiteUpdateInput {
  name?: string;
  /** Moves the site to another address (the old one stops serving). */
  slug?: string;
  spa?: boolean;
  /** `private` keeps the site to signed-in members of the workspace; `public` opens it to all. */
  visibility?: SiteVisibility;
  /**
   * A Tag Manager container ID (`GTM-XXXXXXX`, case-insensitive) to load on every page, or `null`
   * to remove it. Opens two weeks after the workspace was created (403 `forbidden`, reason
   * `too_new`, before then). Don't paste the GTM snippet into the HTML: the site's security
   * policy only allows it when set here.
   */
  gtmId?: string | null;
}

/** The version a deploy created. */
export interface SiteDeploy {
  /** The site id. */
  id: string;
  versionId: string;
  versionNo: number;
  files: number;
  bytes: number;
  /** `pending`: live now while its links are scanned. `flagged`: held until staff review it. */
  safety: 'pending' | 'flagged';
  reasons: string[];
}

export interface SiteStats {
  days: number;
  /** Every view (bots included) and human views. */
  views: number;
  humanViews: number;
  daily: { day: string; views: number; humanViews: number }[];
  /** Where human visitors came from (instagram, google, direct, qr, ...). */
  sources: { source: string; views: number }[];
  countries: { country: string; views: number }[];
  paths: { path: string; views: number }[];
}

/** A file's bytes: text (UTF-8), bytes, or a `Blob`/`File`. */
export type SiteFileContent = string | Uint8Array | ArrayBuffer | ArrayBufferView | Blob;

/**
 * A site's files: `{ 'index.html': '<!doctype html>…', 'logo.png': bytes }`, or a list of
 * `{ path, content }`. Paths are relative (`assets/app.js`); `index.html` is required.
 */
export type SiteFiles =
  | Record<string, SiteFileContent>
  | readonly { path: string; content: SiteFileContent }[];

export interface SiteDeployOptions {
  /** Turn the single-page fallback on or off with this deploy. */
  spa?: boolean;
  /** What changed, for the version history (up to 200 characters). */
  note?: string;
  /** Parallel uploads (default 4). */
  concurrency?: number;
  /** Called after each file is uploaded. */
  onUpload?: (file: { path: string; sha256: string; bytes: number }) => void;
  /**
   * SHA-256 as lowercase hex. WebCrypto (`crypto.subtle`) by default; `@zixip/sdk/node` passes
   * `node:crypto` on runtimes without it (Node 18).
   */
  hash?: (bytes: Uint8Array) => Promise<string>;
}

export interface SiteDeployResult {
  deploy: SiteDeploy;
  /** The site as it is now. */
  site: SiteDetail;
  /** Files whose bytes were sent (the rest were already stored). */
  uploaded: number;
  /**
   * A preview link on Free, or the member sign-in address of a private site.
   */
  preview?: SitePreview;
}

export interface SitePublishInput extends SiteDeployOptions {
  /** The site's name; also how an existing site is found when `slug` is omitted. */
  name: string;
  /** The subdomain. Finds the workspace's site with it, or creates one. */
  slug?: string;
  files: SiteFiles;
  /**
   * Who can open it. Omitted: a new site is public and an existing one keeps its setting. Set
   * before the files go up, so a site turning private never serves them to everyone.
   */
  visibility?: SiteVisibility;
}

export interface SitePublishResult extends SiteDeployResult {
  /** Its address (on Free, or when private, open it with `preview.url`). */
  url: string;
  /** The site was created by this call. */
  created: boolean;
}

/** A site file ready to upload: its clean path, bytes and SHA-256. */
export interface PreparedFile {
  path: string;
  bytes: Uint8Array<ArrayBuffer>;
  sha256: string;
}

const encoder = new TextEncoder();

async function toBytes(content: SiteFileContent): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof content === 'string') return encoder.encode(content);
  if (content instanceof ArrayBuffer) return new Uint8Array(content);
  if (ArrayBuffer.isView(content)) return ownBytes(content);
  if (typeof Blob !== 'undefined' && content instanceof Blob) {
    return new Uint8Array(await content.arrayBuffer());
  }
  throw new TypeError('A site file is a string, bytes or a Blob');
}

/** SHA-256 of `bytes` as hex, with WebCrypto. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle;
  if (!subtle) {
    throw new TypeError(
      'crypto.subtle is unavailable here: pass `hash`, or use deployDir from @zixip/sdk/node',
    );
  }
  const digest = await subtle.digest('SHA-256', ownBytes(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const invalid = (message: string, details?: unknown) =>
  new ValidationError({ code: 'invalid_input', message, details });

/**
 * Normalizes and checks a site's files against {@link SITE_LIMITS} before anything is sent.
 * Throws a `ValidationError` naming the offending paths.
 */
const isFileList = (
  files: SiteFiles,
): files is readonly { path: string; content: SiteFileContent }[] => Array.isArray(files);

export async function prepareSiteFiles(
  files: SiteFiles,
  hash: (bytes: Uint8Array) => Promise<string> = sha256Hex,
): Promise<PreparedFile[]> {
  const entries = isFileList(files)
    ? files
    : Object.entries(files).map(([p, content]) => ({
        path: p,
        content,
      }));
  if (entries.length === 0) throw invalid('A site needs at least an index.html');
  if (entries.length > SITE_LIMITS.files) {
    throw invalid(`A site can have at most ${SITE_LIMITS.files} files (got ${entries.length})`, {
      files: entries.length,
      max: SITE_LIMITS.files,
    });
  }
  const badPaths = entries.filter((e) => !sitePath(e.path)).map((e) => e.path);
  if (badPaths.length > 0) {
    throw invalid(
      `Unsupported file paths or types: ${badPaths.slice(0, 10).join(', ')}${badPaths.length > 10 ? ', …' : ''}. Paths are relative, without hidden parts or "..", and the type must be one of: ${Object.keys(SITE_FILE_TYPES).join(', ')}`,
      { paths: badPaths },
    );
  }
  const seen = new Set<string>();
  const prepared: PreparedFile[] = [];
  let total = 0;
  for (const entry of entries) {
    const clean = sitePath(entry.path)!;
    if (seen.has(clean)) throw invalid(`Duplicate path: ${clean}`, { path: clean });
    seen.add(clean);
    const bytes = await toBytes(entry.content);
    if (bytes.byteLength > SITE_LIMITS.fileBytes) {
      throw invalid(`${clean} is ${mb(bytes.byteLength)}; a file can be at most 5 MB`, {
        path: clean,
        bytes: bytes.byteLength,
        max: SITE_LIMITS.fileBytes,
      });
    }
    total += bytes.byteLength;
    prepared.push({ path: clean, bytes, sha256: '' });
  }
  if (total > SITE_LIMITS.versionBytes) {
    throw invalid(`The site is ${mb(total)}; a version can hold at most 25 MB`, {
      bytes: total,
      max: SITE_LIMITS.versionBytes,
    });
  }
  if (!seen.has('index.html')) throw invalid('A site needs an index.html at its root');
  await Promise.all(
    prepared.map(async (file) => {
      file.sha256 = await hash(file.bytes);
    }),
  );
  return prepared;
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Runs `work` over `items`, `limit` at a time. */
async function eachLimit<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const item = items[next++]!;
      await work(item);
    }
  });
  await Promise.all(workers);
}

/** `zixip.sites`. */
export class Sites extends APIResource {
  /** Every site of the workspace (archived ones included), the plan's limit and storage. */
  list(options?: RequestOptions): Promise<SiteList> {
    return this.getJson<SiteList>('/sites', undefined, options);
  }

  /** One site with its versions and the files being served. */
  async get(siteId: string, options?: RequestOptions): Promise<SiteDetail> {
    const res = await this.getJson<{ site: SiteDetail }>(
      path`/sites/${siteId}`,
      undefined,
      options,
    );
    return res.site;
  }

  /**
   * Creates an empty site (`sites.max` on the plan). Deploy files to put it live.
   * @example const site = await zixip.sites.create({ name: 'Café Luna', slug: 'cafeluna' });
   */
  async create(input: SiteCreateInput, options?: RequestOptions): Promise<SiteDetail> {
    const res = await this.send<{ site: SiteDetail }>('POST', '/sites', { body: input }, options);
    return res.site;
  }

  /** Renames a site, moves it to another address, or turns the single-page fallback on or off. */
  async update(
    siteId: string,
    input: SiteUpdateInput,
    options?: RequestOptions,
  ): Promise<SiteDetail> {
    const res = await this.send<{ site: SiteDetail }>(
      'PATCH',
      path`/sites/${siteId}`,
      { body: input },
      options,
    );
    return res.site;
  }

  /** Takes a site down (visitors get "paused"); it still counts toward `sites.max`. */
  archive(siteId: string, options?: RequestOptions): Promise<SiteDetail> {
    return this.#setStatus(siteId, 'archived', options);
  }

  /** Puts an archived site back up. */
  restore(siteId: string, options?: RequestOptions): Promise<SiteDetail> {
    return this.#setStatus(siteId, 'active', options);
  }

  async #setStatus(
    siteId: string,
    status: 'archived' | 'active',
    options?: RequestOptions,
  ): Promise<SiteDetail> {
    const res = await this.send<{ site: SiteDetail }>(
      'PUT',
      path`/sites/${siteId}/status`,
      { body: { status } },
      options,
    );
    return res.site;
  }

  /** Deletes a site: its address is free again; custom domains on it go back to short links. */
  async delete(siteId: string, options?: RequestOptions): Promise<{ id: string; deleted: true }> {
    const res = await this.send<{ site: { id: string; deleted: true } }>(
      'DELETE',
      path`/sites/${siteId}`,
      {},
      options,
    );
    return res.site;
  }

  /**
   * Serves an earlier version again (rollback, or forward). A blocked version can't be published.
   * @example await zixip.sites.publishVersion(siteId, 3);
   */
  async publishVersion(
    siteId: string,
    versionNo: number,
    options?: RequestOptions,
  ): Promise<SiteDetail> {
    const res = await this.send<{ site: SiteDetail }>(
      'POST',
      path`/sites/${siteId}/versions/${versionNo}/publish`,
      {},
      options,
    );
    return res.site;
  }

  /**
   * An hour-long link for an ordinary Free preview, or a member sign-in address for a private site.
   * @example const { url } = await zixip.sites.preview(siteId);
   */
  async preview(
    siteId: string,
    to: {
      /** A path on the site to land on (`/menu?table=4`); default its home. */
      path?: string;
      /** One of the site's own hosts (a custom domain); default its subdomain. */
      host?: string;
    } = {},
    options?: RequestOptions,
  ): Promise<SitePreview> {
    const res = await this.send<{ preview: SitePreview }>(
      'POST',
      path`/sites/${siteId}/preview`,
      { body: to },
      options,
    );
    return res.preview;
  }

  /** Views per day, source, country and path over the last `days` days (1–365, default 30). */
  async stats(
    siteId: string,
    params: { days?: number } = {},
    options?: RequestOptions,
  ): Promise<SiteStats> {
    const res = await this.getJson<{ stats: SiteStats }>(
      path`/sites/${siteId}/stats`,
      { days: params.days },
      options,
    );
    return res.stats;
  }

  /** Which of these SHA-256 hashes the workspace still has to upload (`POST /site-files/check`). */
  async missingFiles(hashes: readonly string[], options?: RequestOptions): Promise<string[]> {
    const res = await this.send<{ missing: string[] }>(
      'POST',
      '/site-files/check',
      { body: { hashes } },
      options,
    );
    return res.missing;
  }

  /**
   * Uploads one file's bytes (`PUT /site-files/{sha256}`). `path` decides its type and whether
   * its text is checked; `siteId` lets the checks see the site's address.
   */
  async uploadFile(
    file: { path: string; bytes: Uint8Array; sha256: string },
    siteId?: string,
    options?: RequestOptions,
  ): Promise<{ sha256: string; bytes: number }> {
    const res = await this.send<{ file: { sha256: string; bytes: number } }>(
      'PUT',
      path`/site-files/${file.sha256}`,
      {
        query: { path: file.path, site: siteId },
        rawBody: ownBytes(file.bytes),
        contentType: 'application/octet-stream',
      },
      options,
    );
    return res.file;
  }

  /**
   * Publishes `files` as the site's new version: hashes them, uploads only what the workspace
   * doesn't have yet (4 at a time), then deploys the manifest. Live in seconds.
   * @example
   * await zixip.sites.deploy(siteId, {
   *   'index.html': '<!doctype html><h1>Hi</h1>',
   *   'logo.png': await readFile('logo.png'),
   * });
   */
  async deploy(
    siteId: string,
    files: SiteFiles,
    options: SiteDeployOptions = {},
    requestOptions?: RequestOptions,
  ): Promise<SiteDeployResult> {
    const prepared = await prepareSiteFiles(files, options.hash);
    return this.#deployPrepared(siteId, prepared, options, requestOptions);
  }

  async #deployPrepared(
    siteId: string,
    prepared: readonly PreparedFile[],
    options: SiteDeployOptions,
    requestOptions: RequestOptions | undefined,
  ): Promise<SiteDeployResult> {
    const bySha = new Map<string, PreparedFile>();
    for (const file of prepared) {
      const existing = bySha.get(file.sha256);
      if (!existing || (siteTextPath(file.path) && !siteTextPath(existing.path))) {
        bySha.set(file.sha256, file);
      }
    }
    let uploaded = 0;
    const upload = async (hashes: readonly string[]) => {
      const queue = hashes.flatMap((h) => {
        const file = bySha.get(h);
        return file ? [file] : [];
      });
      await eachLimit(queue, options.concurrency ?? 4, async (file) => {
        await this.uploadFile(file, siteId, requestOptions);
        uploaded++;
        options.onUpload?.({ path: file.path, sha256: file.sha256, bytes: file.bytes.byteLength });
      });
    };
    await upload(await this.missingFiles([...bySha.keys()], requestOptions));

    const body = {
      files: prepared.map((f) => ({ path: f.path, sha256: f.sha256 })),
      ...(options.spa === undefined ? {} : { spa: options.spa }),
      ...(options.note ? { note: options.note } : {}),
    };
    const deploy = () =>
      this.send<{ deploy: SiteDeploy; site: SiteDetail }>(
        'POST',
        path`/sites/${siteId}/deploy`,
        { body },
        requestOptions,
      );
    try {
      return { ...(await deploy()), uploaded };
    } catch (error) {
      // A file vanished between the check and the deploy: upload what's missing, try once more.
      const missing = missingOf(error);
      if (!missing) throw error;
      await upload(missing);
      return { ...(await deploy()), uploaded };
    }
  }

  /**
   * The one call an agent needs: finds the workspace's site by `slug` (or by `name` without one),
   * creates it if there's none, puts it back up if it was archived, and deploys `files`.
   * @example
   * const { url } = await zixip.sites.publish({
   *   name: 'Café Luna',
   *   slug: 'cafeluna',
   *   files: { 'index.html': html, 'styles.css': css },
   * });
   */
  async publish(input: SitePublishInput, options?: RequestOptions): Promise<SitePublishResult> {
    const { name, slug, files, visibility, ...deployOptions } = input;
    // Check the files before creating anything.
    const prepared = await prepareSiteFiles(files, deployOptions.hash);
    const { sites } = await this.list(options);
    const wanted = slug?.trim().toLowerCase();
    let site: Site | undefined = wanted
      ? sites.find((s) => s.slug === wanted)
      : sites.find((s) => s.name === name.trim());
    let created = false;
    if (!site) {
      site = await this.create(
        {
          name,
          ...(wanted ? { slug: wanted } : {}),
          ...(deployOptions.spa === undefined ? {} : { spa: deployOptions.spa }),
          ...(visibility ? { visibility } : {}),
        },
        options,
      );
      created = true;
    } else {
      if (site.status === 'archived') site = await this.restore(site.id, options);
      if (visibility && site.visibility !== visibility) {
        site = await this.update(site.id, { visibility }, options);
      }
    }
    const result = await this.#deployPrepared(site.id, prepared, deployOptions, options);
    return { ...result, url: result.site.url, created };
  }
}

/** The hashes a deploy refused as not uploaded (`details.missing`), if that's why it failed. */
function missingOf(error: unknown): string[] | null {
  if (!(error instanceof ValidationError)) return null;
  const given = error.detail('missing');
  const missing = Array.isArray(given)
    ? given.filter((h): h is string => typeof h === 'string')
    : [];
  return missing.length > 0 ? missing : null;
}

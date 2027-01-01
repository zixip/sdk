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
import { type RequestOptions, ownBytes, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime, Permission } from '../types.ts';

import { sha256Hex } from '../site-rules.ts';
export { sha256Hex, SITE_LIMITS, SITE_FILE_TYPES, sitePath, siteTextPath } from '../site-rules.ts';

export interface SiteVersion {
  versionNo: number;
  fileCount: number;
  totalBytes: number;
  /**
   * The content checks' verdict: `pending` (check `site.checking` before sharing),
   * `clean`, `flagged` (password or card fields, or a brand in the address: held until staff
   * review it) or `blocked`.
   */
  safety: 'pending' | 'clean' | 'flagged' | 'blocked';
  /** Why it was flagged: `credential_field`, `card_field`, `impersonation`, ... */
  reasons: string[];
  /** Staff reviewed it (a reviewed flagged version is served). */
  reviewed: boolean;
  note: string;
  /**
   * What this version's code may do as the member who opens the private site (ADR-0027), e.g.
   * `['lead:read']`; empty for most versions.
   */
  access: Permission[];
  createdAt: IsoDateTime;
}

/**
 * What visitors get now. `resting`: the site used this month's views on a plan that caps them
 * (Free, `viewsMonthlyLimit`), so visitors see a "back soon" page until the 1st; an upgrade puts
 * it back at once. `preview`: the workspace's plan can't publish sites, so the site is served only
 * through a private preview link (`sites.preview()`); it goes live as soon as the workspace
 * upgrades.
 */
export type SiteState =
  | 'live'
  | 'resting'
  | 'preview'
  | 'empty'
  | 'archived'
  | 'in_review'
  | 'blocked';

/**
 * Who can open a site: `public` (everyone) or `private` (only signed-in members of the
 * workspace; anyone else is asked to sign in to Zixip).
 */
export type SiteVisibility = 'public' | 'private';

/**
 * An ordinary preview opens until `expiresAt`. For a workspace-private site, `url` is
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
  /**
   * Whether the plan runs Tag Manager (paid plans; not Free). Without it, `gtmId` can't be set and
   * one kept from a paid plan isn't loaded.
   */
  tagManager: boolean;
  /** When the owner enables customer accounts, link to this URL. Never embed a sign-in form. */
  customerAccountUrl?: string;
  state: SiteState;
  /** True while the selected public version waits for a safety check. */
  checking?: boolean;
  /** The version being served. */
  published: SiteVersion | null;
  /** Custom domains serving it (see `domains.setUse`). */
  domains: { id: string; hostname: string; status: string; url: string }[];
  /** Human views in the last 30 days. */
  views30d: number;
  /** Human views this calendar month, in the workspace's timezone. */
  viewsThisMonth: number;
  /**
   * Views a month the plan allows each site (Free: 1,000), or `null` for no limit. Past it the
   * site rests (`state` `resting`) until the 1st.
   */
  viewsMonthlyLimit: number | null;
  /**
   * What the live version's code may do as the signed-in member who opens the site (a private
   * site that declares `access`), or `null` when it declares nothing.
   */
  memberApi?: SiteMemberApi | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

/** A private site's member API (`Zixip.forSite()` as the member who opened it). */
export interface SiteMemberApi {
  /** What the live version declares (`access` on deploy). */
  declared: Permission[];
  /** What its code can do now: declared, held by whoever deployed and published it. */
  granted: Permission[];
  /**
   * Why some or all of it is off (the deployer or publisher no longer holds it, or left), with
   * their name; deploying or publishing it again restores it. Null when all of it is on.
   */
  off: { reason: 'deployer' | 'publisher'; name: string | null; missing: Permission[] } | null;
  /** Who deployed the live version. */
  deployedBy: { name: string | null } | null;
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
  /** Sites go live; false keeps them as private previews until the workspace upgrades. */
  canPublish: boolean;
  /** File storage the workspace uses (each distinct file once) and may use. */
  storage: { usedBytes: number; maxBytes: number };
  /** Where new sites are served: `{scheme}://{slug}.{domain}`. */
  address: { scheme: string; domain: string };
  /** The caller can deploy and change sites. */
  canWrite: boolean;
  /** Scopes this caller can grant a private site. Null when the plan lacks member access. */
  declarableAccess:
    | (
        | 'lead:read'
        | 'lead:write'
        | 'record:read'
        | 'record:write'
        | 'link:read'
        | 'link:write'
        | 'link:publish'
        | 'page:read'
        | 'page:publish'
      )[]
    | null;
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
  /** Reject the change if someone has edited the site since you read it. */
  expectedUpdatedAt?: IsoDateTime;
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
  /** True while a new public version must wait for the safety check. */
  waitsForCheck?: boolean;
  /** The site id. */
  id: string;
  versionId: string;
  versionNo: number;
  files: number;
  bytes: number;
  /** `pending`: live now while its links are scanned. `flagged`: held until staff review it. */
  safety: 'pending' | 'flagged';
  reasons: string[];
  /** What the version's code may do as the member who opens the site. */
  access?: Permission[];
}

export interface SiteStats {
  days: number;
  /** Every view (bots included) and human views. */
  views: number;
  humanViews: number;
  /** Workspace calendar days, oldest first, including days with zero views. */
  daily: { day: string; views: number; humanViews: number }[];
  /**
   * Where human visitors came from: `qr`, `nfc`, `link` (the workspace's own QR codes, NFC tags and
   * short links), `instagram`, `search`, `direct`… (`ViewSource`).
   */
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
  /** Reject a stale publish. sites.publish fills this from the selected site by default. */
  expectedUpdatedAt?: IsoDateTime;
  /** Turn the single-page fallback on or off with this deploy. */
  spa?: boolean;
  /** What changed, for the version history (up to 200 characters). */
  note?: string;
  /**
   * Private sites only: what this version's code may do as the signed-in member who opens it
   * (`['lead:read']`), with no key in the page. You need each permission yourself; each member
   * agrees before it first runs as them. Such a version runs only scripts from its own files.
   */
  access?: Permission[];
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
   * A preview link for a workspace without publishing, or the member sign-in address of a private site.
   */
  preview?: SitePreview;
}

export interface SitePublishInput extends SiteDeployOptions {
  /** Refuse to replace an existing site matched by slug or name. */
  createOnly?: boolean;
  /** The site's name; also how an existing site is found when `slug` is omitted. */
  name: string;
  /** The subdomain. Finds the workspace's site with it, or creates one. */
  slug?: string;
  files: SiteFiles;
  /**
   * Who can open it. Omitted: a new site is public and an existing one keeps its setting. Making
   * a site public with a new version never publishes the previous private files.
   */
  visibility?: SiteVisibility;
}

export interface SitePublishResult extends SiteDeployResult {
  /** Its address. For a private site or preview, use `preview.url`. */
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

/** File checks and conversions load only when publishing, never when opening a team tool. */
export async function prepareSiteFiles(
  files: SiteFiles,
  hash: (bytes: Uint8Array) => Promise<string> = sha256Hex,
  access?: readonly string[],
): Promise<PreparedFile[]> {
  const { prepare } = await import('../site-files.ts');
  return prepare(files, hash, access);
}

/** `zixip.sites`. */
export class Sites extends APIResource {
  /** Publish a new contact site or private tool. Never replaces an existing site. */
  async start(
    input: import('../starters.ts').StarterOptions & { name: string; slug?: string },
    options?: RequestOptions,
  ) {
    const { siteStarter } = await import('../starters.ts');
    return this.publish({ name: input.name, slug: input.slug, ...siteStarter(input) }, options);
  }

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
   * An hour-long link for an ordinary preview, or a member sign-in address for a private site.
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
    const prepared = await prepareSiteFiles(files, options.hash, options.access);
    return this.#deployPrepared(siteId, prepared, options, requestOptions);
  }

  async #deployPrepared(
    siteId: string,
    prepared: readonly PreparedFile[],
    options: SiteDeployOptions,
    requestOptions: RequestOptions | undefined,
    review?: Pick<Site, 'visibility'> & { expectedUpdatedAt: string },
  ): Promise<SiteDeployResult> {
    const { publishPrepared } = await import('../site-files.ts');
    return publishPrepared(prepared, {
      ...options,
      check: (hashes) => this.missingFiles(hashes, requestOptions),
      upload: (file) => this.uploadFile(file, siteId, requestOptions),
      publish: (body) =>
        this.send<{ deploy: SiteDeploy; site: SiteDetail }>(
          'POST',
          path`/sites/${siteId}/deploy`,
          { body: review ? { ...body, ...review } : body },
          requestOptions,
        ),
    });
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
    const { preparePublish } = await import('../site-files.ts');
    const { site, created, prepared, deployOptions } = await preparePublish(this, input, options);
    const result = await this.#deployPrepared(site.id, prepared, deployOptions, options, {
      expectedUpdatedAt: site.updatedAt,
      visibility: input.visibility ?? site.visibility,
    });
    if (site.status === 'archived') result.site = await this.restore(site.id, options);
    return { ...result, url: result.site.url, created };
  }
}

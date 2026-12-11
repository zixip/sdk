import { type RequestOptions } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';
/** What a site may hold. Checked by the API on every deploy; the SDK checks them first. */
export declare const SITE_LIMITS: {
    /** Files per version. */
    readonly files: 200;
    /** Bytes per file (5 MB). */
    readonly fileBytes: number;
    /** Bytes per version (25 MB). */
    readonly versionBytes: number;
    /** Characters per path. */
    readonly pathLength: 200;
};
/** File extensions a site may serve, with the content type each is served as. */
export declare const SITE_FILE_TYPES: Readonly<Record<string, string>>;
/** Whether deploying these bytes at this path requires text content review. */
export declare function siteTextPath(filePath: string): boolean;
/**
 * A file's path as the site serves it (`assets/app.js`; a leading `./` or `/` is dropped), or
 * null when the API would refuse it: `..`, hidden files, characters other than letters, digits,
 * `.`, `_`, `-`, or a type a site can't serve (see {@link SITE_FILE_TYPES}).
 */
export declare function sitePath(raw: string): string | null;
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
    domains: {
        id: string;
        hostname: string;
        status: string;
        url: string;
    }[];
    /** Human views in the last 30 days. */
    views30d: number;
    createdAt: IsoDateTime;
    updatedAt: IsoDateTime;
}
/** A site with its version history (newest first, up to 50) and the served version's files. */
export interface SiteDetail extends Site {
    versions: SiteVersion[];
    files: {
        path: string;
        contentType: string;
        bytes: number;
    }[];
}
export interface SiteList {
    sites: Site[];
    /** Sites the plan allows (`sites.max`). */
    max: number;
    /** Sites go live; false (Free) keeps them as private previews until the workspace upgrades. */
    canPublish: boolean;
    /** File storage the workspace uses (each distinct file once) and may use. */
    storage: {
        usedBytes: number;
        maxBytes: number;
    };
    /** Where new sites are served: `{scheme}://{slug}.{domain}`. */
    address: {
        scheme: string;
        domain: string;
    };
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
    daily: {
        day: string;
        views: number;
        humanViews: number;
    }[];
    /** Where human visitors came from (instagram, google, direct, qr, ...). */
    sources: {
        source: string;
        views: number;
    }[];
    countries: {
        country: string;
        views: number;
    }[];
    paths: {
        path: string;
        views: number;
    }[];
}
/** A file's bytes: text (UTF-8), bytes, or a `Blob`/`File`. */
export type SiteFileContent = string | Uint8Array | ArrayBuffer | ArrayBufferView | Blob;
/**
 * A site's files: `{ 'index.html': '<!doctype html>…', 'logo.png': bytes }`, or a list of
 * `{ path, content }`. Paths are relative (`assets/app.js`); `index.html` is required.
 */
export type SiteFiles = Record<string, SiteFileContent> | readonly {
    path: string;
    content: SiteFileContent;
}[];
export interface SiteDeployOptions {
    /** Turn the single-page fallback on or off with this deploy. */
    spa?: boolean;
    /** What changed, for the version history (up to 200 characters). */
    note?: string;
    /** Parallel uploads (default 4). */
    concurrency?: number;
    /** Called after each file is uploaded. */
    onUpload?: (file: {
        path: string;
        sha256: string;
        bytes: number;
    }) => void;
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
/** SHA-256 of `bytes` as hex, with WebCrypto. */
export declare function sha256Hex(bytes: Uint8Array): Promise<string>;
export declare function prepareSiteFiles(files: SiteFiles, hash?: (bytes: Uint8Array) => Promise<string>): Promise<PreparedFile[]>;
/** `zixip.sites`. */
export declare class Sites extends APIResource {
    #private;
    /** Every site of the workspace (archived ones included), the plan's limit and storage. */
    list(options?: RequestOptions): Promise<SiteList>;
    /** One site with its versions and the files being served. */
    get(siteId: string, options?: RequestOptions): Promise<SiteDetail>;
    /**
     * Creates an empty site (`sites.max` on the plan). Deploy files to put it live.
     * @example const site = await zixip.sites.create({ name: 'Café Luna', slug: 'cafeluna' });
     */
    create(input: SiteCreateInput, options?: RequestOptions): Promise<SiteDetail>;
    /** Renames a site, moves it to another address, or turns the single-page fallback on or off. */
    update(siteId: string, input: SiteUpdateInput, options?: RequestOptions): Promise<SiteDetail>;
    /** Takes a site down (visitors get "paused"); it still counts toward `sites.max`. */
    archive(siteId: string, options?: RequestOptions): Promise<SiteDetail>;
    /** Puts an archived site back up. */
    restore(siteId: string, options?: RequestOptions): Promise<SiteDetail>;
    /** Deletes a site: its address is free again; custom domains on it go back to short links. */
    delete(siteId: string, options?: RequestOptions): Promise<{
        id: string;
        deleted: true;
    }>;
    /**
     * Serves an earlier version again (rollback, or forward). A blocked version can't be published.
     * @example await zixip.sites.publishVersion(siteId, 3);
     */
    publishVersion(siteId: string, versionNo: number, options?: RequestOptions): Promise<SiteDetail>;
    /**
     * An hour-long link for an ordinary Free preview, or a member sign-in address for a private site.
     * @example const { url } = await zixip.sites.preview(siteId);
     */
    preview(siteId: string, to?: {
        /** A path on the site to land on (`/menu?table=4`); default its home. */
        path?: string;
        /** One of the site's own hosts (a custom domain); default its subdomain. */
        host?: string;
    }, options?: RequestOptions): Promise<SitePreview>;
    /** Views per day, source, country and path over the last `days` days (1–365, default 30). */
    stats(siteId: string, params?: {
        days?: number;
    }, options?: RequestOptions): Promise<SiteStats>;
    /** Which of these SHA-256 hashes the workspace still has to upload (`POST /site-files/check`). */
    missingFiles(hashes: readonly string[], options?: RequestOptions): Promise<string[]>;
    /**
     * Uploads one file's bytes (`PUT /site-files/{sha256}`). `path` decides its type and whether
     * its text is checked; `siteId` lets the checks see the site's address.
     */
    uploadFile(file: {
        path: string;
        bytes: Uint8Array;
        sha256: string;
    }, siteId?: string, options?: RequestOptions): Promise<{
        sha256: string;
        bytes: number;
    }>;
    /**
     * Publishes `files` as the site's new version: hashes them, uploads only what the workspace
     * doesn't have yet (4 at a time), then deploys the manifest. Live in seconds.
     * @example
     * await zixip.sites.deploy(siteId, {
     *   'index.html': '<!doctype html><h1>Hi</h1>',
     *   'logo.png': await readFile('logo.png'),
     * });
     */
    deploy(siteId: string, files: SiteFiles, options?: SiteDeployOptions, requestOptions?: RequestOptions): Promise<SiteDeployResult>;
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
    publish(input: SitePublishInput, options?: RequestOptions): Promise<SitePublishResult>;
}

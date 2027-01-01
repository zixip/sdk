/**
 * What every entry shares and nothing heavy: the version, where each brand's API lives, the client
 * options and a hosted site's meta tags (no runtime imports). The browser core (`/_zixip/sdk/core.js`) and the forms module
 * use this without pulling in the API client and its resources.
 */
import type { FetchLike } from './http.ts';
import type { Brand } from './types.ts';

export const VERSION = '0.2.0';

/** Zixip's free short-link domain (codes, names and QR codes); `zixipDomains.free`. */
export const FREE_LINK_DOMAIN = 'zixip.to';

/** Where each brand's API lives. */
export const BASE_URLS: Record<Brand, string> = {
  zixip: 'https://app.zixip.com/api',
  untura: 'https://partners.untura.co/api',
};

export interface ZixipOptions {
  /**
   * An API key (`zx_live_...` or `ut_live_...`), sent as `Authorization: Bearer`. Keep read and
   * write keys on a server. Omit it to use the signed-in session's cookies instead (same-origin apps).
   */
  apiKey?: string | undefined;
  /**
   * The workspace to act in. Optional with an API key (keys belong to one workspace: it's looked
   * up once with `GET /key`); required with a session.
   */
  orgId?: string | undefined;
  /** The API's base URL, e.g. `http://localhost:3000/api`. Overrides `brand`. */
  baseUrl?: string | undefined;
  /** `zixip` (default) or `untura`. Inferred from a `ut_` key when neither this nor `baseUrl` is set. */
  brand?: Brand | undefined;
  /** A custom `fetch` (proxies, tests, older runtimes). The global one by default. */
  fetch?: FetchLike | undefined;
  /** Per-attempt timeout in milliseconds (default 30 000). */
  timeoutMs?: number | undefined;
  /** Retries after rate limits, 502/503/504 and network errors (default 2). */
  maxRetries?: number | undefined;
  /** Extra headers on every request. */
  headers?: Record<string, string> | undefined;
  /** `include` / `same-origin` to send session cookies (Zixip's own app). Unset by default. */
  credentials?: RequestInit['credentials'] | undefined;
  /**
   * Set by `Zixip.forSite()` on a private site that declares access (`<meta name="zixip-access">`):
   * the client calls as the signed-in member through the site's own `/_zixip`, refuses what the
   * site didn't declare, and waits for a user gesture before writes (ADR-0027).
   */
  siteAccess?: readonly string[] | undefined;
  /**
   * Set by `Zixip.forSite()` with `siteAccess` (`<meta name="zixip-version">`): the version this
   * page belongs to, sent with every member call. Only the live version's pages are answered.
   */
  siteVersion?: string | undefined;
}

/** What a hosted site's pages carry (injected at the edge into every HTML response). */
export interface SiteMeta {
  /** `<meta name="zixip-site">`: the site's id. */
  siteId: string;
  /** `<meta name="zixip-api">`: the API the site talks to, e.g. `https://app.zixip.com/api`. */
  apiUrl: string;
  /**
   * `<meta name="zixip-access">`: what a private site's code may do as the signed-in member, e.g.
   * `['lead:read']`; empty on every other site.
   */
  access: string[];
  /** `<meta name="zixip-version">`: the version this page belongs to, on those sites; else ''. */
  version: string;
}

/** The smallest `document` {@link siteMeta} needs (tests pass a fake). */
export interface MetaDocument {
  querySelector(selectors: string): { getAttribute(name: string): string | null } | null;
}

/**
 * The hosted site this page belongs to, from its `zixip-site` and `zixip-api` meta tags; null
 * outside a browser or on any other website.
 */
export function siteMeta(
  doc: MetaDocument | undefined = (globalThis as { document?: MetaDocument }).document,
): SiteMeta | null {
  if (!doc) return null;
  const read = (name: string) =>
    doc.querySelector(`meta[name="${name}"]`)?.getAttribute('content')?.trim() ?? '';
  const siteId = read('zixip-site');
  const apiUrl = read('zixip-api');
  if (!siteId || !/^https?:\/\//.test(apiUrl)) return null;
  const access = read('zixip-access')
    .split(/\s+/)
    .filter((p) => /^[a-z_]+:[a-z_]+$/.test(p));
  const version = read('zixip-version');
  return {
    siteId,
    apiUrl: apiUrl.replace(/\/+$/, ''),
    access,
    version: /^[0-9a-f-]{36}$/.test(version) ? version : '',
  };
}

export function baseUrlOf(options: ZixipOptions): string {
  const brand: Brand = options.brand ?? (options.apiKey?.startsWith('ut_') ? 'untura' : 'zixip');
  return (options.baseUrl ?? BASE_URLS[brand]).replace(/\/+$/, '');
}

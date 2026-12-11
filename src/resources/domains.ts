/**
 * Domains names can be claimed on, and the workspace's own custom domains (for short links, a
 * page or a hosted site). Listing needs `link:read`; custom domains need `integration:manage`
 * (write keys have it); names live in `zixip.links.names`.
 */
import { type RequestOptions, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';

export interface NameDomain {
  id: string;
  hostname: string;
  tier: 'selfserve' | 'vertical' | 'custom';
  /** The plan it needs; null = any. */
  minPlan: string | null;
  /** The workspace's plan can claim names here now. */
  available: boolean;
  /** A premium domain (zap.to, apply.to): names from Starter up. */
  premium: boolean;
  /** Random links can live here too (`links.create({ …, domainId })`), when `available`. */
  codes: boolean;
  /** Names held here (not links inside them) and how many the plan includes here. */
  names: { used: number; included: number };
  /** The workspace's names here: links can live inside them (`links.names.add({ linkId, domainId, name: 'company/promo' })`). */
  mine: string[];
}

export interface CustomDomain {
  id: string;
  hostname: string;
  status: 'pending' | 'active' | 'frozen' | 'suspended' | 'retired' | (string & {});
  verifiedAt: IsoDateTime | null;
  /** Where the bare domain redirects; null = the default. */
  rootUrl: string | null;
  /** What it serves: short links (default), one page at its root, or a hosted site. */
  use: DomainUse;
  /** The page it serves (`use: 'page'`). */
  pageId: string | null;
  /** The site it serves (`use: 'site'`). */
  siteId: string | null;
  /** Its Cloudflare custom hostname (certificate) once issued; null before, or in development. */
  hostnameId: string | null;
  /** What to publish while it's pending: TXT `record` = `value`, and a CNAME to `cname`. */
  dns: { record: string; value: string; cname: string };
  /** Names claimed on it. */
  names: number;
}

/** What a custom domain serves. */
export type DomainUse = 'links' | 'page' | 'site';

export interface DomainUseInput {
  use: DomainUse;
  /** With `use: 'page'`: one of the workspace's pages. */
  pageId?: string | null;
  /** With `use: 'site'`: one of the workspace's sites. */
  siteId?: string | null;
}

export interface DomainList {
  /** Domains names can be claimed on: ours that take names, then the verified custom ones. */
  domains: NameDomain[];
  custom: CustomDomain[];
  limits: {
    /** Names on our domains: held; included on every reachable domain plus add-on names. */
    names: { used: number; max: number; extra: number };
    custom: { used: number; max: number };
  };
}

/** `zixip.domains`. */
export class Domains extends APIResource {
  /** Every domain the workspace can use, its custom domains and the plan's limits. */
  list(options?: RequestOptions): Promise<DomainList> {
    return this.getJson('/domains', undefined, options);
  }

  /**
   * Connects a custom domain (pending until verified). Publish the DNS records from `list()`.
   * @example await zixip.domains.add('go.yourbrand.com');
   */
  add(hostname: string, options?: RequestOptions): Promise<{ id: string; hostname: string }> {
    return this.send('POST', '/domains', { body: { hostname } }, options);
  }

  /** Looks up the TXT record now and activates the domain when it's there. */
  verify(
    domainId: string,
    options?: RequestOptions,
  ): Promise<{
    id: string;
    verified: boolean;
    status: 'pending' | 'active' | 'frozen' | 'suspended' | 'retired';
  }> {
    return this.send('POST', path`/domains/${domainId}/verify`, {}, options);
  }

  /** Where the bare domain sends visitors (null for the default). */
  setRoot(
    domainId: string,
    rootUrl: string | null,
    options?: RequestOptions,
  ): Promise<{ id: string; rootUrl: string | null }> {
    return this.send('PUT', path`/domains/${domainId}/root`, { body: { rootUrl } }, options);
  }

  /**
   * What a verified custom domain serves: short links (`links`), a page at its root (`page`) or a
   * hosted site (`site`). A domain still holding short-link names can't leave `links`; use a
   * subdomain for each (`brand.com` → site, `go.brand.com` → links).
   * @example await zixip.domains.setUse(domainId, { use: 'site', siteId: site.id });
   */
  setUse(
    domainId: string,
    input: DomainUseInput,
    options?: RequestOptions,
  ): Promise<{ id: string; use: DomainUse; pageId: string | null; siteId: string | null }> {
    return this.send('PUT', path`/domains/${domainId}/use`, { body: input }, options);
  }

  /** Disconnects a custom domain. */
  remove(domainId: string, options?: RequestOptions): Promise<{ id: string; status: 'retired' }> {
    return this.send('DELETE', path`/domains/${domainId}`, {}, options);
  }
}

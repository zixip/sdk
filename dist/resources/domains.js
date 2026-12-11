/**
 * Domains names can be claimed on, and the workspace's own custom domains (for short links, a
 * page or a hosted site). Listing needs `link:read`; custom domains need `integration:manage`
 * (write keys have it); names live in `zixip.links.names`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.domains`. */
export class Domains extends APIResource {
    /** Every domain the workspace can use, its custom domains and the plan's limits. */
    list(options) {
        return this.getJson('/domains', undefined, options);
    }
    /**
     * Connects a custom domain (pending until verified). Publish the DNS records from `list()`.
     * @example await zixip.domains.add('go.yourbrand.com');
     */
    add(hostname, options) {
        return this.send('POST', '/domains', { body: { hostname } }, options);
    }
    /** Looks up the TXT record now and activates the domain when it's there. */
    verify(domainId, options) {
        return this.send('POST', path `/domains/${domainId}/verify`, {}, options);
    }
    /** Where the bare domain sends visitors (null for the default). */
    setRoot(domainId, rootUrl, options) {
        return this.send('PUT', path `/domains/${domainId}/root`, { body: { rootUrl } }, options);
    }
    /**
     * What a verified custom domain serves: short links (`links`), a page at its root (`page`) or a
     * hosted site (`site`). A domain still holding short-link names can't leave `links`; use a
     * subdomain for each (`brand.com` → site, `go.brand.com` → links).
     * @example await zixip.domains.setUse(domainId, { use: 'site', siteId: site.id });
     */
    setUse(domainId, input, options) {
        return this.send('PUT', path `/domains/${domainId}/use`, { body: input }, options);
    }
    /** Disconnects a custom domain. */
    remove(domainId, options) {
        return this.send('DELETE', path `/domains/${domainId}`, {}, options);
    }
}
//# sourceMappingURL=domains.js.map
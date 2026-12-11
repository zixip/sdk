/**
 * Short links, QR codes and NFC tags: each link has a destination, optional smart routing, and
 * entry points (codes, names, tags) that lead to it. Reading needs `link:read`; creating and
 * renaming `link:write`; changing where a link goes `link:publish` (write keys have both).
 */
import { ZixipError } from '../errors.js';
import { path } from '../http.js';
import { FREE_LINK_DOMAIN as FREE_DOMAIN } from '../base.js';
import { APIResource } from '../resource.js';
import { breakdownQuery } from './analytics.js';
/** `zixip.links.names`: `/name` and `/name/link` addresses for a link on our domains or yours. */
export class LinkNames extends APIResource {
    /**
     * Adds a name for a link (`apply.to/company`), or puts the link inside a name
     * (`apply.to/company/promo`).
     * Names count per domain (Pro: 1 on each standard domain; Business: 4, and 1 on each premium
     * one); add-on names go on any. Refusals: `LimitReachedError` (`names.per_domain`,
     * `names.per_premium_domain` or `links.max`), `EntitlementError` (the domain needs a higher plan).
     * @example await zixip.links.names.add({ linkId, domainId, name: 'company' }); // apply.to/company
     */
    add(input, options) {
        return this.send('POST', '/names', { body: input }, options);
    }
    /** Retires a name (the entry point id from `link.entryPoints`). */
    remove(entryPointId, options) {
        return this.send('DELETE', path `/names/${entryPointId}`, {}, options);
    }
}
/** `zixip.links`. */
export class Links extends APIResource {
    names = new LinkNames(this.core);
    /**
     * Every link of the workspace, oldest first (archived ones included), across every page. To
     * stop early or handle one page at a time, use {@link Links.listPaged}.
     * @example const links = await zixip.links.list();
     */
    async list(options) {
        return this.listPaged({}, options).toArray();
    }
    /**
     * One link: where it goes, its routing rules, expiry, password and QR design. `NotFoundError`
     * when it isn't the workspace's.
     * @example const link = await zixip.links.get(linkId);
     */
    async get(linkId, options) {
        const res = await this.getJson(path `/links/${linkId}`, undefined, options);
        return res.link;
    }
    /**
     * The workspace's links, oldest first (archived ones included), up to 5000 per page. Await it
     * for the first page or iterate it for every link.
     * @example
     * for await (const link of zixip.links.listPaged()) {
     *   console.log(link.name, link.target);
     * }
     */
    listPaged(params = {}, options) {
        return this.paginate(async (cursor) => {
            const res = await this.getJson('/links', { cursor: cursor ?? params.cursor, limit: params.limit }, options);
            // An API from before pagination sends no `next`: everything came at once.
            const next = res.next ?? null;
            return { data: res.links, nextCursor: next, hasMore: next !== null };
        });
    }
    /**
     * Creates a short link with a code on the free domain. Safe to retry: an idempotency key is
     * generated when you don't pass one.
     * @example
     * const link = await zixip.links.create({ name: 'Menu', target: { type: 'url', url: 'https://cafe.co/menu' } });
     */
    async create(input, options) {
        const res = await this.send('POST', '/links', { body: input, autoIdempotencyKey: true }, options);
        return res.link;
    }
    /** Creates up to 500 links at once (all or nothing). */
    bulkCreate(input, options) {
        return this.send('POST', '/links/bulk', { body: input }, options);
    }
    /** Renames a link or replaces its tags (up to 10). */
    async update(linkId, input, options) {
        const res = await this.send('PATCH', path `/links/${linkId}`, { body: input }, options);
        return res.link;
    }
    /**
     * Changes where a link goes by default, keeping its rules, expiry, password and fresh-tap.
     * @example await zixip.links.setTarget(linkId, { type: 'page', pageId });
     */
    async setTarget(linkId, target, options) {
        const res = await this.send('PUT', path `/links/${linkId}/target`, { body: { target } }, options);
        return res.link;
    }
    /**
     * Replaces a link's whole routing: default, rules, expiry and password.
     * @example
     * await zixip.links.setRouting(linkId, {
     *   target: { type: 'url', url: 'https://cafe.co' },
     *   rules: [{ kind: 'os', os: ['ios'], target: { type: 'url', url: 'https://apps.apple.com/app/id1' } }],
     * });
     */
    async setRouting(linkId, input, options) {
        const res = await this.send('PUT', path `/links/${linkId}/routing`, { body: input }, options);
        return res.link;
    }
    /** Archives a link: its codes stop redirecting and it stops counting toward the plan. */
    async archive(linkId, options) {
        const res = await this.send('POST', path `/links/${linkId}/archive`, {}, options);
        return res.link;
    }
    /** Brings an archived link back as it was. */
    async restore(linkId, options) {
        const res = await this.send('POST', path `/links/${linkId}/restore`, {}, options);
        return res.link;
    }
    /** Turns on the link's dynamic QR code (`/q/{code}`); a no-op when it already has one. */
    async enableQr(linkId, options) {
        const res = await this.send('POST', path `/links/${linkId}/qr`, {}, options);
        return res.qr;
    }
    /** Saves the QR code's look (null for the default). */
    setQrDesign(linkId, design, options) {
        return this.send('PUT', path `/links/${linkId}/qr-design`, { body: { design } }, options);
    }
    /** NTAG 424 tags open the link only from genuine, never-seen taps (check-ins, stamps). */
    setFreshTap(linkId, on, options) {
        return this.send('PUT', path `/links/${linkId}/fresh-tap`, { body: { on } }, options);
    }
    /**
     * Breakdowns for one link: series, countries, systems, channels, devices, referrers, rules.
     * @example const stats = await zixip.links.stats(linkId, { days: 7, channel: 'qr' });
     */
    stats(linkId, params = {}, options) {
        return this.getJson(path `/links/${linkId}/stats`, breakdownQuery(params), options);
    }
    /**
     * The link's QR code as an SVG string, the way the dashboard draws it: it encodes the link's
     * `HTTPS://{HOST}/Q/{CODE}` address (so a printed code keeps working wherever the link points
     * later), in the link's saved design unless `qr` overrides it. Needs a code: see `enableQr`.
     * @example document.querySelector('#qr').innerHTML = await zixip.links.qrSvg(linkId, { size: 512 });
     */
    async qrSvg(linkId, qr = {}, options) {
        const link = await this.get(linkId, options);
        const codes = link.entryPoints.filter((e) => e.kind === 'code');
        const entry = codes.find((e) => e.status === 'active') ??
            codes.find((e) => e.status !== 'retired' && e.status !== 'blocked');
        if (!entry) {
            throw new ZixipError({
                code: 'no_code',
                message: 'This link has no code for a QR yet: call links.enableQr(linkId) first',
            });
        }
        // Loaded on demand so the client doesn't carry the QR encoder until it's used.
        const { qrSvg } = await import('../qr.js');
        const design = link.qrDesign;
        return qrSvg(`HTTPS://${entry.host.toUpperCase()}/Q/${entry.key}`, {
            ...(design && {
                color: design.fg,
                background: design.bg,
                modules: design.modules,
                finders: design.finders,
                logo: design.logo,
                frame: design.frame,
            }),
            ...qr,
        });
    }
    /**
     * The public address of a link's QR code as a PNG (`GET /api/qr/{CODE}.png`), in its saved
     * design: for an `<img>`, an email or a download. Codes on the free domain (zixip.to) whose
     * QR is on (`enableQr`); no key needed to open it.
     * @example img.src = zixip.links.qrPngUrl(link.code);
     */
    qrPngUrl(code) {
        return `${this.core.http.config.baseUrl}/qr/${encodeURIComponent(code.toUpperCase())}.png`;
    }
    /**
     * The link's QR code as PNG bytes (1024 px, its saved design), e.g. to save to a file.
     * @example await writeFile('menu-qr.png', await zixip.links.qrPng(linkId));
     */
    async qrPng(linkId, options) {
        const link = await this.get(linkId, options);
        const entry = link.entryPoints.find((e) => e.kind === 'code' && e.status === 'active' && e.host === FREE_DOMAIN);
        if (!entry || !link.qr) {
            throw new ZixipError({
                code: 'no_code',
                message: `This link has no QR code on ${FREE_DOMAIN} yet: call links.enableQr(linkId) first`,
            });
        }
        return this.core.http.request({
            method: 'GET',
            path: `/qr/${encodeURIComponent(entry.key.toUpperCase())}.png`,
            responseType: 'bytes',
        }, options);
    }
    /** How the link looks when shared (its preview) and whether phones open it in its app. */
    sharing(linkId, options) {
        return this.getJson(path `/links/${linkId}/sharing`, undefined, options);
    }
    /**
     * The title, description and image chat apps and social networks show when the link is shared
     * (Pro and Business); null goes back to the destination's own.
     * @example await zixip.links.setPreview(linkId, { title: 'Spring menu', description: '', image: '' });
     */
    async setPreview(linkId, preview, options) {
        const res = await this.send('PUT', path `/links/${linkId}/preview`, { body: { preview } }, options);
        return res.link;
    }
    /**
     * Phones open the destination in its app when it's installed (YouTube, Instagram, TikTok,
     * Spotify, WhatsApp, Amazon, Google Maps, X, Facebook, LinkedIn, Telegram), else on the web
     * (Starter and up).
     */
    async setDeepLink(linkId, enabled, options) {
        const res = await this.send('PUT', path `/links/${linkId}/deep-link`, { body: { enabled } }, options);
        return res.link;
    }
    /** What the plan allows in the link editor (rule kinds, passwords, analytics level). */
    features(options) {
        return this.getJson('/link-features', undefined, options);
    }
}
//# sourceMappingURL=links.js.map
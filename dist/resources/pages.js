/**
 * Pages on the content domain: link-in-bio profiles, menus and forms. Each save publishes a new
 * version (history is append-only). Reading needs `page:read`; creating `page:write`; publishing
 * `page:publish` (write keys have both). Form responses need `lead:read`; their CSV `lead:export`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
import { completeProps } from '../block-props.js';
/** `zixip.pages.responses`: answers to a form page. */
export class PageResponses extends APIResource {
    /**
     * A form page's responses, newest first, 50 per page.
     * @example for await (const r of zixip.pages.responses.list(pageId)) console.log(r.answers);
     */
    list(pageId, params = {}, options) {
        return this.paginate(async (cursor) => {
            const res = await this.getJson(path `/pages/${pageId}/responses`, { cursor: cursor ?? params.cursor }, options);
            return {
                data: res.responses,
                nextCursor: res.nextCursor,
                hasMore: res.nextCursor !== null,
                total: res.total,
            };
        });
    }
    /** KPIs and one summary per question of the published form. */
    summary(pageId, options) {
        return this.getJson(path `/pages/${pageId}/responses/summary`, undefined, options);
    }
    /** Every response as CSV text. Needs `lead:export` (a signed-in owner or admin). */
    exportCsv(pageId, options) {
        return this.send('GET', path `/pages/${pageId}/responses.csv`, { responseType: 'text' }, options);
    }
}
/** A block id the document doesn't use yet. */
function newBlockId(doc) {
    const used = new Set(doc.blocks.map((b) => b.id));
    for (;;) {
        const id = Array.from({ length: 10 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
        if (!used.has(id))
            return id;
    }
}
export class Pages extends APIResource {
    responses = new PageResponses(this.core);
    /**
     * The workspace's pages, with the plan's page limit and branding.
     * @example const { pages } = await zixip.pages.list();
     */
    list(options) {
        return this.getJson('/pages', undefined, options);
    }
    /** One page with its current document and assets. */
    /**
     * A page's content to keep: its summary, document (blocks, theme) and uploads' addresses.
     * @example await Bun.write('page.json', JSON.stringify(await zixip.pages.export(id)));
     */
    export(pageId, options) {
        return this.getJson(path `/pages/${pageId}/export.json`, undefined, options);
    }
    async get(pageId, options) {
        const res = await this.getJson(path `/pages/${pageId}`, undefined, options);
        return res.page;
    }
    /**
     * Creates a page. Safe to retry: an idempotency key is generated when you don't pass one.
     * @example const page = await zixip.pages.create({ title: 'Café Luna', locale: 'es' });
     */
    async create(input, options) {
        const res = await this.send('POST', '/pages', { body: input, autoIdempotencyKey: true }, options);
        return res.page;
    }
    /**
     * Publishes a new version of the page (title, labels' language and document). Live within
     * about a minute. Pass `baseVersion` so a teammate's publish in between isn't overwritten.
     * @example
     * const page = await zixip.pages.get(pageId);
     * await zixip.pages.update(pageId, {
     *   title: page.title,
     *   doc: { ...page.doc, theme: { preset: 'night' } },
     *   baseVersion: page.versionNo,
     * });
     */
    async update(pageId, input, options) {
        const res = await this.send('PUT', path `/pages/${pageId}`, { body: input }, options);
        return res.page;
    }
    /**
     * Adds or changes the page's shop: Inventory as a small online shop. Visitors pick quantities
     * and "Order" records the order and sends it to `checkout` (WhatsApp, a text message, your own
     * payment page or email). Settings left out keep their value; a new shop starts with
     * `source: 'all'` and `contact: 'optional'`, and goes at the end of the page. Prices, pictures
     * and sold-out stay live from Inventory; Zixip never takes the payment.
     * @example
     * await zixip.pages.editShop(pageId, { checkout: { via: 'whatsapp', whatsapp: '+573001234567' } });
     */
    editShop(pageId, shop, options) {
        return this.#editBlock(pageId, 'shop', shop, options);
    }
    /**
     * Sets a menu's sections and items (send all of `sections`); the title and other settings left
     * out stay. On a page without a menu, one is added at the end.
     * @example
     * await zixip.pages.editMenu(pageId, {
     *   sections: [{ name: 'Coffee', items: [{ name: 'Latte', price: '$4.50' }] }],
     * });
     */
    editMenu(pageId, menu, options) {
        return this.#editBlock(pageId, 'menu', menu, options);
    }
    /**
     * Sets a form's questions (send all of `fields`; keep each question's `id` when rewording it so
     * earlier answers stay matched) and texts. On a page without a form, one is added at the end.
     * @example
     * await zixip.pages.editForm(pageId, {
     *   fields: [{ id: 'name', kind: 'name', label: 'Your name', required: true }],
     * });
     */
    editForm(pageId, form, options) {
        return this.#editBlock(pageId, 'form', form, options);
    }
    /**
     * Changes how the page looks: palette, buttons, font, header layout and favicon. Only the fields
     * given change.
     * @example await zixip.pages.setTheme(pageId, { preset: 'night', icon: { type: 'emoji', emoji: '☕' } });
     */
    async setTheme(pageId, change, options) {
        const page = await this.get(pageId, options);
        const { icon, ...rest } = change;
        const theme = {
            ...page.doc.theme,
            ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)),
        };
        if (icon === 'default')
            delete theme.icon;
        else if (icon)
            theme.icon = icon;
        return this.update(pageId, { title: page.title, doc: { ...page.doc, theme } }, options);
    }
    async #editBlock(pageId, type, given, options = {}) {
        const { blockId, ...request } = options;
        const page = await this.get(pageId, request);
        const ofType = page.doc.blocks.filter((b) => b.type === type);
        const target = blockId
            ? ofType.find((b) => b.id === blockId)
            : ofType.length === 1
                ? ofType[0]
                : undefined;
        if (blockId && !target)
            throw new TypeError(`No ${type} block ${blockId} on this page`);
        if (!blockId && ofType.length > 1) {
            throw new TypeError(`This page has ${ofType.length} ${type} blocks (${ofType.map((b) => b.id).join(', ')}): pass blockId`);
        }
        const props = completeProps(type, target?.props, {
            ...given,
        });
        const id = target?.id ?? newBlockId(page.doc);
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the API checks the whole document
        const block = { id, type, props };
        const blocks = target
            ? page.doc.blocks.map((b) => (b.id === id ? { ...b, props } : b))
            : [...page.doc.blocks, block];
        const published = await this.update(pageId, { title: page.title, doc: { ...page.doc, blocks } }, request);
        return { ...published, blockId: id };
    }
    /** Takes a page offline (`archived`) or brings it back (`active`). */
    async setStatus(pageId, status, options) {
        const res = await this.send('PUT', path `/pages/${pageId}/status`, { body: { status } }, options);
        return res.page;
    }
    /** Takes a page offline (same as `setStatus(pageId, 'archived')`). */
    archive(pageId, options) {
        return this.setStatus(pageId, 'archived', options);
    }
    /** Brings an archived page back (same as `setStatus(pageId, 'active')`). */
    restore(pageId, options) {
        return this.setStatus(pageId, 'active', options);
    }
    /** The page's last 50 versions, newest first. */
    async versions(pageId, options) {
        const res = await this.getJson(path `/pages/${pageId}/versions`, undefined, options);
        return res.versions;
    }
    /** Publishes an earlier version again, as a new version. */
    async restoreVersion(pageId, versionNo, options) {
        const res = await this.send('POST', path `/pages/${pageId}/versions/${versionNo}/restore`, {}, options);
        return res.page;
    }
    /** Human views of the page over the last `days` (default 30). Needs `analytics:read`. */
    stats(pageId, params = {}, options) {
        return this.getJson(path `/pages/${pageId}/stats`, params, options);
    }
    /** Clicks per link, button and card of the page, with CTR. Needs `analytics:read`. */
    clicks(pageId, params = {}, options) {
        return this.getJson(path `/pages/${pageId}/clicks`, params, options);
    }
    /**
     * Google reviews blocks: how many places the plan covers (`max`) and the pages show (`used`),
     * and whether `searchPlaces` is switched on (`available`).
     */
    reviewPlaces(options) {
        return this.getJson('/places', undefined, options);
    }
    /**
     * Place ids on Google matching a business's name and city, best first (for a `reviews` block's
     * `placeId`). Ids only: check one with `https://www.google.com/maps/search/?api=1&query={name}&query_place_id={id}`.
     */
    searchPlaces(query, lang = 'en', options) {
        return this.getJson('/places/search', { q: query, lang }, options);
    }
}
//# sourceMappingURL=pages.js.map
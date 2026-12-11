export const VERSION = '0.1.0';
/** Zixip's free short-link domain (codes, names and QR codes); `zixipDomains.free`. */
export const FREE_LINK_DOMAIN = 'zixip.to';
/** Where each brand's API lives. */
export const BASE_URLS = {
    zixip: 'https://app.zixip.com/api',
    untura: 'https://partners.untura.co/api',
};
/**
 * The hosted site this page belongs to, from its `zixip-site` and `zixip-api` meta tags; null
 * outside a browser or on any other website.
 */
export function siteMeta(doc = globalThis.document) {
    if (!doc)
        return null;
    const read = (name) => doc.querySelector(`meta[name="${name}"]`)?.getAttribute('content')?.trim() ?? '';
    const siteId = read('zixip-site');
    const apiUrl = read('zixip-api');
    if (!siteId || !/^https?:\/\//.test(apiUrl))
        return null;
    return { siteId, apiUrl: apiUrl.replace(/\/+$/, '') };
}
export function baseUrlOf(options) {
    const brand = options.brand ?? (options.apiKey?.startsWith('ut_') ? 'untura' : 'zixip');
    return (options.baseUrl ?? BASE_URLS[brand]).replace(/\/+$/, '');
}
//# sourceMappingURL=base.js.map
/**
 * Scan analytics: human scans and taps of the workspace's links (bots and previews are left out).
 * Needs `analytics:read` (read keys have it). How far back you can look and whether breakdowns
 * appear depends on the plan (`level`, `retentionDays`).
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
function filterValue(value) {
    if (typeof value === 'string')
        return value;
    if ('not' in value) {
        const not = value.not;
        return `!${typeof not === 'string' ? not : not.join(',')}`;
    }
    return value.join(',');
}
/** Range, filters and `links` as query parameters. */
export function breakdownQuery(params) {
    const { country, os, channel, device, browser, referrer, tag, ...rest } = params;
    const query = { ...rest };
    const filters = { country, os, channel, device, browser, referrer, tag };
    for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== null)
            query[key] = filterValue(value);
    }
    return query;
}
export class Analytics extends APIResource {
    /**
     * Raw events (every scan, visit and click, one row each) as daily CSV files, within the plan's
     * analytics history. `exports.list` says which days have a file; `exports.download(day)` returns
     * its CSV. `EntitlementError` when the plan keeps no history (Free), `NotFoundError` for a day
     * without events or before `earliest`.
     * @example
     * const { days } = await zixip.analytics.exports.list({ from: '2026-11-01', to: '2026-11-30' });
     * const csv = await zixip.analytics.exports.download(days[0]);
     */
    exports = {
        list: (params, options) => this.getJson('/stats/exports', params, options),
        download: (day, options) => this.send('GET', path `/stats/exports/${day}`, { responseType: 'text' }, options),
    };
    /**
     * Scan totals per link and a daily series for the last `days` (default 30).
     * @example const { total, links } = await zixip.analytics.scans({ days: 7 });
     */
    scans(params = {}, options) {
        return this.getJson('/stats', params, options);
    }
    /**
     * Breakdowns for the whole workspace (or the `links` picked): series, countries, systems,
     * channels, devices, browsers, referrers and scans per link.
     * @example await zixip.analytics.breakdown({ interval: 'mtd', country: { not: 'US' }, channel: 'nfc' });
     */
    breakdown(params = {}, options) {
        return this.getJson('/stats/breakdown', breakdownQuery(params), options);
    }
    /**
     * The single scans behind the numbers, newest first, with the same range and filters.
     * @example for await (const scan of zixip.analytics.events({ days: 1 })) console.log(scan.at, scan.country);
     */
    events(params = {}, options) {
        return this.paginate(async (cursor) => {
            const { events, next, ...rest } = await this.getJson('/stats/events', breakdownQuery({ ...params, cursor: cursor ?? params.cursor }), options);
            return { ...rest, data: events, nextCursor: next, hasMore: next !== null };
        });
    }
}
//# sourceMappingURL=analytics.js.map
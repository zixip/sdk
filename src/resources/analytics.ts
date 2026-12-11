/**
 * Scan analytics: human scans and taps of the workspace's links (bots and previews are left out).
 * Needs `analytics:read` (read keys have it). How far back you can look and whether breakdowns
 * appear depends on the plan (`level`, `retentionDays`).
 */
import { type Query, type RequestOptions, path } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import type { IsoDate, IsoDateTime } from '../types.ts';

export type AnalyticsLevel = 'counts' | 'full';

interface PlanWindow {
  /** `counts`: totals only; `full`: series and breakdowns. */
  level: AnalyticsLevel;
  /** The workspace's day boundary for series. */
  timezone: string;
  /** Days of history the plan shows; 0 = totals only. */
  retentionDays: number;
}

/** `GET /stats`: totals per link and a daily series. */
export interface ScanStats extends PlanWindow {
  /** Human scans, all time. */
  total: number;
  links: { linkId: string; scans: number }[];
  /** Full analytics only: every day from `from` to `to`, oldest first. */
  series: {
    from: IsoDate;
    to: IsoDate;
    days: { day: IsoDate; scans: number; visitors: number }[];
  } | null;
}

export interface Breakdown {
  key: string;
  scans: number;
}

/** A filter value: one key, several (`['US', 'CO']`: is one of), or `{ not }` to exclude them. */
export type FilterValue = string | readonly string[] | { not: string | readonly string[] };

/**
 * Narrow every number by country (`US`), os, channel (`nfc`, `qr`, `link`), device, browser,
 * referrer (`direct` = none) or link tag. Keys are the ones breakdowns return.
 */
export interface BreakdownFilters {
  country?: FilterValue;
  os?: FilterValue;
  channel?: FilterValue;
  device?: FilterValue;
  browser?: FilterValue;
  referrer?: FilterValue;
  tag?: FilterValue;
}

/**
 * The window: `start` and `end` (`YYYY-MM-DD`, both or neither), else `interval`, else `days`
 * (default 30). Clamped to the plan's retention.
 */
export interface RangeParams {
  days?: number;
  interval?: 'mtd' | 'qtd' | 'ytd' | 'all';
  start?: IsoDate;
  end?: IsoDate;
}

export interface BreakdownParams extends RangeParams, BreakdownFilters {}

export interface WorkspaceBreakdownParams extends BreakdownParams {
  /** Only these links (up to 200 ids). */
  links?: readonly string[];
}

export interface ScanBreakdown extends PlanWindow {
  /** Human scans, all time. */
  total: number;
  series: {
    from: IsoDate;
    to: IsoDate;
    days: { day: IsoDate; scans: number; visitors: number }[];
  } | null;
  /** Over the series window, most first; null without full analytics. */
  countries: Breakdown[] | null;
  os: Breakdown[] | null;
  channels: Breakdown[] | null;
  devices: Breakdown[] | null;
  browsers: Breakdown[] | null;
  referrers: Breakdown[] | null;
  /** Scans per smart-routing rule index (A/B and targeting results). */
  rules: { index: number; scans: number }[] | null;
  /** The workspace view only: scans per link (key = link id). */
  links: Breakdown[] | null;
  /** The filters applied, normalized (`country: '!US,CO'`). */
  filters: Partial<Record<keyof BreakdownFilters, string>>;
  /** The same totals over the period right before; null when retention doesn't reach it. */
  previous: { from: IsoDate; to: IsoDate; scans: number; visitors: number } | null;
  /** The oldest day the plan reaches; null without full analytics. */
  earliest: IsoDate | null;
}

/** One human scan. */
export interface ScanEvent {
  id: string;
  at: IsoDateTime;
  linkId: string | null;
  country: string;
  device: string;
  browser: string;
  os: string;
  referrer: string;
  channel: string;
}

export interface ScanEventParams extends WorkspaceBreakdownParams {
  /** Events per page, 1–1000 (default 50). */
  limit?: number;
  cursor?: string;
}

export interface ScanEventPage extends Page<ScanEvent>, PlanWindow {
  /** The window the events come from; null without full analytics. */
  from: IsoDate | null;
  to: IsoDate | null;
}

function filterValue(value: FilterValue): string {
  if (typeof value === 'string') return value;
  if ('not' in value) {
    const not = value.not;
    return `!${typeof not === 'string' ? not : not.join(',')}`;
  }
  return value.join(',');
}

/** Range, filters and `links` as query parameters. */
export function breakdownQuery(
  params: WorkspaceBreakdownParams & { limit?: number; cursor?: string },
): Query {
  const { country, os, channel, device, browser, referrer, tag, ...rest } = params;
  const query: Query = { ...rest };
  const filters = { country, os, channel, device, browser, referrer, tag };
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null) query[key] = filterValue(value);
  }
  return query;
}

/** `zixip.analytics`. */
/** Raw event exports: which days have a file, and the earliest day the plan's history reaches. */
export interface EventExportDays {
  /** `YYYY-MM-DD`, oldest first. */
  days: string[];
  earliest: string;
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
  readonly exports = {
    list: (
      params: { from: string; to: string },
      options?: RequestOptions,
    ): Promise<EventExportDays> => this.getJson('/stats/exports', params, options),
    download: (day: string, options?: RequestOptions): Promise<string> =>
      this.send<string>('GET', path`/stats/exports/${day}`, { responseType: 'text' }, options),
  };

  /**
   * Scan totals per link and a daily series for the last `days` (default 30).
   * @example const { total, links } = await zixip.analytics.scans({ days: 7 });
   */
  scans(params: { days?: number } = {}, options?: RequestOptions): Promise<ScanStats> {
    return this.getJson<ScanStats>('/stats', params, options);
  }

  /**
   * Breakdowns for the whole workspace (or the `links` picked): series, countries, systems,
   * channels, devices, browsers, referrers and scans per link.
   * @example await zixip.analytics.breakdown({ interval: 'mtd', country: { not: 'US' }, channel: 'nfc' });
   */
  breakdown(
    params: WorkspaceBreakdownParams = {},
    options?: RequestOptions,
  ): Promise<ScanBreakdown> {
    return this.getJson<ScanBreakdown>('/stats/breakdown', breakdownQuery(params), options);
  }

  /**
   * The single scans behind the numbers, newest first, with the same range and filters.
   * @example for await (const scan of zixip.analytics.events({ days: 1 })) console.log(scan.at, scan.country);
   */
  events(
    params: ScanEventParams = {},
    options?: RequestOptions,
  ): PagePromise<ScanEvent, ScanEventPage> {
    return this.paginate<ScanEvent, ScanEventPage>(async (cursor) => {
      const { events, next, ...rest } = await this.getJson<
        PlanWindow & {
          from: string | null;
          to: string | null;
          events: ScanEvent[];
          next: string | null;
        }
      >('/stats/events', breakdownQuery({ ...params, cursor: cursor ?? params.cursor }), options);
      return { ...rest, data: events, nextCursor: next, hasMore: next !== null };
    });
  }
}

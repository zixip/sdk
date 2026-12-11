import { type RequestOptions } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import type { QrSvgOptions } from '../qr.ts';
import { APIResource } from '../resource.ts';
import type { DateInput, IsoDateTime, QrDesign, RoutingRule, Target } from '../types.ts';
import { type BreakdownParams, type ScanBreakdown } from './analytics.ts';
/** A link's destination as stored: like {@link Target}, phone numbers in E.164. */
export type LinkTarget = Target;
export interface EntryPoint {
    id: string;
    /** `code`: a short code (`zixip.to/AB12CD`); `slug`: a name (`zixip.to/cafe`). */
    kind: 'code' | 'slug';
    key: string;
    host: string;
    status: 'in_stock' | 'assigned' | 'active' | 'paused' | 'blocked' | 'retired' | (string & {});
    /** An Untura NFC tag from a batch (transferable). */
    tag: boolean;
    /** An NTAG 424 tag whose taps are verified (fresh-tap capable). */
    secure: boolean;
}
export interface Link {
    id: string;
    name: string;
    status: 'active' | 'archived';
    /** The default destination; null until one is set (e.g. a fresh handle). */
    target: LinkTarget | null;
    /** Smart routing on top of the default, in the order it's checked. */
    rules: RoutingRule[];
    expires: {
        at: IsoDateTime;
        url: string | null;
    } | null;
    /** Visitors type a password first. */
    password: boolean;
    /** The workspace handle (one per workspace, can't be archived). */
    handle: boolean;
    tags: string[];
    qrDesign: QrDesign | null;
    revNo: number | null;
    /** Has a dynamic QR code. */
    qr: boolean;
    /** A destination was found dangerous: visitors get a warning page. */
    blocked: boolean;
    /** Held until staff review it. */
    held: boolean;
    freshTap: boolean;
    entryPoints: EntryPoint[];
    createdBy: {
        id: string;
        name: string;
    } | null;
    createdAt: IsoDateTime;
}
export interface LinkListParams {
    /** Start after this page (a page's `nextCursor`). */
    cursor?: string;
    /** Links per page: up to 5000, the default. */
    limit?: number;
}
/** One page of {@link Links.listPaged}. */
export type LinkPage = Page<Link>;
export interface LinkCreateInput {
    /** Up to 80 characters. */
    name: string;
    target: Target;
    /**
     * Where its random code lives: a domain from `domains.list()` with `codes` and `available`
     * (premium ones like zap.to from Starter up). Default: the free domain.
     */
    domainId?: string;
}
export interface LinkCreated {
    id: string;
    name: string;
    /** The random code: the link lives at `{host}/{code}`. */
    code: string;
    /** The domain the code is on (the free one unless `domainId` picked another). */
    host: string;
    target: Target;
}
export interface LinkBulkInput {
    /** Up to 500 links, all or nothing. */
    links: {
        name: string;
        url: string;
        tags?: string[];
    }[];
    /** Give every new link its dynamic QR code too. */
    qr?: boolean;
}
export interface LinkRoutingInput {
    /** Where everyone else goes. */
    target: Target;
    /** Up to 15 rules, checked in order. */
    rules?: RoutingRule[];
    /** From `at`, send visitors to `url` (or show "expired"); null removes it. */
    expires?: {
        at: DateInput;
        url?: string;
    } | null;
    /** A new password (6–128 characters); null removes it; omitted keeps the current one. */
    password?: string | null;
}
export interface LinkFeatures {
    /** Rule kinds the plan allows (`default`, `os`, `country`, `schedule`, `ab`). */
    rules: string[];
    password: boolean;
    /** Own link previews (Pro and Business). */
    preview?: boolean;
    /** Open in the app on phones (Starter and up). */
    deep?: boolean;
    analytics: 'counts' | 'full';
}
/** A link's own preview: '' parts use what the destination says about itself. */
export interface LinkPreviewInput {
    title: string;
    description: string;
    /** An https image address (1200×630 shows best), or ''. */
    image: string;
}
/** How a link looks when it's shared, and whether phones open it in its app. */
export interface LinkSharing {
    preview: {
        custom: LinkPreviewInput | null;
        /** What the destination says about itself (fetched by Zixip), or null. */
        fetched: {
            title: string;
            description: string | null;
            image: string | null;
            siteName: string | null;
        } | null;
    };
    deepLink: {
        enabled: boolean;
        /** The app that opens the destination (`youtube`, `instagram`, `spotify`…), or null. */
        app: {
            id: string;
            name: string;
        } | null;
    };
}
export interface NameInput {
    linkId: string;
    /** A domain from `domains.list().domains` (a premium or verified custom domain). */
    domainId: string;
    /**
     * A name, 3–48 letters, numbers and dashes (`company`), or a link inside a name the workspace
     * holds on that domain (`company/promo`, 1–48 after the slash; counts toward `links.max`).
     */
    name: string;
}
/** `zixip.links.names`: `/name` and `/name/link` addresses for a link on our domains or yours. */
export declare class LinkNames extends APIResource {
    /**
     * Adds a name for a link (`apply.to/company`), or puts the link inside a name
     * (`apply.to/company/promo`).
     * Names count per domain (Pro: 1 on each standard domain; Business: 4, and 1 on each premium
     * one); add-on names go on any. Refusals: `LimitReachedError` (`names.per_domain`,
     * `names.per_premium_domain` or `links.max`), `EntitlementError` (the domain needs a higher plan).
     * @example await zixip.links.names.add({ linkId, domainId, name: 'company' }); // apply.to/company
     */
    add(input: NameInput, options?: RequestOptions): Promise<{
        id: string;
        host: string;
        name: string;
        linkId: string;
    }>;
    /** Retires a name (the entry point id from `link.entryPoints`). */
    remove(entryPointId: string, options?: RequestOptions): Promise<{
        id: string;
        status: 'retired';
    }>;
}
/** `zixip.links`. */
export declare class Links extends APIResource {
    readonly names: LinkNames;
    /**
     * Every link of the workspace, oldest first (archived ones included), across every page. To
     * stop early or handle one page at a time, use {@link Links.listPaged}.
     * @example const links = await zixip.links.list();
     */
    list(options?: RequestOptions): Promise<Link[]>;
    /**
     * One link: where it goes, its routing rules, expiry, password and QR design. `NotFoundError`
     * when it isn't the workspace's.
     * @example const link = await zixip.links.get(linkId);
     */
    get(linkId: string, options?: RequestOptions): Promise<Link>;
    /**
     * The workspace's links, oldest first (archived ones included), up to 5000 per page. Await it
     * for the first page or iterate it for every link.
     * @example
     * for await (const link of zixip.links.listPaged()) {
     *   console.log(link.name, link.target);
     * }
     */
    listPaged(params?: LinkListParams, options?: RequestOptions): PagePromise<Link, LinkPage>;
    /**
     * Creates a short link with a code on the free domain. Safe to retry: an idempotency key is
     * generated when you don't pass one.
     * @example
     * const link = await zixip.links.create({ name: 'Menu', target: { type: 'url', url: 'https://cafe.co/menu' } });
     */
    create(input: LinkCreateInput, options?: RequestOptions): Promise<LinkCreated>;
    /** Creates up to 500 links at once (all or nothing). */
    bulkCreate(input: LinkBulkInput, options?: RequestOptions): Promise<{
        created: {
            id: string;
            name: string;
            code: string;
        }[];
    }>;
    /** Renames a link or replaces its tags (up to 10). */
    update(linkId: string, input: {
        name?: string;
        tags?: string[];
    }, options?: RequestOptions): Promise<{
        id: string;
        changed: boolean;
    }>;
    /**
     * Changes where a link goes by default, keeping its rules, expiry, password and fresh-tap.
     * @example await zixip.links.setTarget(linkId, { type: 'page', pageId });
     */
    setTarget(linkId: string, target: Target, options?: RequestOptions): Promise<{
        id: string;
        revNo: number;
        target: Target;
    }>;
    /**
     * Replaces a link's whole routing: default, rules, expiry and password.
     * @example
     * await zixip.links.setRouting(linkId, {
     *   target: { type: 'url', url: 'https://cafe.co' },
     *   rules: [{ kind: 'os', os: ['ios'], target: { type: 'url', url: 'https://apps.apple.com/app/id1' } }],
     * });
     */
    setRouting(linkId: string, input: LinkRoutingInput, options?: RequestOptions): Promise<{
        id: string;
        revNo: number;
    }>;
    /** Archives a link: its codes stop redirecting and it stops counting toward the plan. */
    archive(linkId: string, options?: RequestOptions): Promise<{
        id: string;
        status: 'archived';
    }>;
    /** Brings an archived link back as it was. */
    restore(linkId: string, options?: RequestOptions): Promise<{
        id: string;
        status: 'active';
    }>;
    /** Turns on the link's dynamic QR code (`/q/{code}`); a no-op when it already has one. */
    enableQr(linkId: string, options?: RequestOptions): Promise<{
        id: string;
        code: string;
    }>;
    /** Saves the QR code's look (null for the default). */
    setQrDesign(linkId: string, design: QrDesign | null, options?: RequestOptions): Promise<{
        ok: true;
    }>;
    /** NTAG 424 tags open the link only from genuine, never-seen taps (check-ins, stamps). */
    setFreshTap(linkId: string, on: boolean, options?: RequestOptions): Promise<{
        changed: boolean;
    }>;
    /**
     * Breakdowns for one link: series, countries, systems, channels, devices, referrers, rules.
     * @example const stats = await zixip.links.stats(linkId, { days: 7, channel: 'qr' });
     */
    stats(linkId: string, params?: BreakdownParams, options?: RequestOptions): Promise<ScanBreakdown>;
    /**
     * The link's QR code as an SVG string, the way the dashboard draws it: it encodes the link's
     * `HTTPS://{HOST}/Q/{CODE}` address (so a printed code keeps working wherever the link points
     * later), in the link's saved design unless `qr` overrides it. Needs a code: see `enableQr`.
     * @example document.querySelector('#qr').innerHTML = await zixip.links.qrSvg(linkId, { size: 512 });
     */
    qrSvg(linkId: string, qr?: QrSvgOptions, options?: RequestOptions): Promise<string>;
    /**
     * The public address of a link's QR code as a PNG (`GET /api/qr/{CODE}.png`), in its saved
     * design: for an `<img>`, an email or a download. Codes on the free domain (zixip.to) whose
     * QR is on (`enableQr`); no key needed to open it.
     * @example img.src = zixip.links.qrPngUrl(link.code);
     */
    qrPngUrl(code: string): string;
    /**
     * The link's QR code as PNG bytes (1024 px, its saved design), e.g. to save to a file.
     * @example await writeFile('menu-qr.png', await zixip.links.qrPng(linkId));
     */
    qrPng(linkId: string, options?: RequestOptions): Promise<Uint8Array>;
    /** How the link looks when shared (its preview) and whether phones open it in its app. */
    sharing(linkId: string, options?: RequestOptions): Promise<LinkSharing>;
    /**
     * The title, description and image chat apps and social networks show when the link is shared
     * (Pro and Business); null goes back to the destination's own.
     * @example await zixip.links.setPreview(linkId, { title: 'Spring menu', description: '', image: '' });
     */
    setPreview(linkId: string, preview: LinkPreviewInput | null, options?: RequestOptions): Promise<{
        id: string;
        revNo: number;
    }>;
    /**
     * Phones open the destination in its app when it's installed (YouTube, Instagram, TikTok,
     * Spotify, WhatsApp, Amazon, Google Maps, X, Facebook, LinkedIn, Telegram), else on the web
     * (Starter and up).
     */
    setDeepLink(linkId: string, enabled: boolean, options?: RequestOptions): Promise<{
        id: string;
        revNo: number;
    }>;
    /** What the plan allows in the link editor (rule kinds, passwords, analytics level). */
    features(options?: RequestOptions): Promise<LinkFeatures>;
}

import { type MetaDocument, type ZixipOptions, siteMeta } from './base.ts';
import { type RequestOptions } from './http.ts';
import { Analytics } from './resources/analytics.ts';
import { ApiKeys } from './resources/apiKeys.ts';
import { Assets } from './resources/assets.ts';
import { Billing } from './resources/billing.ts';
import { Claims } from './resources/claims.ts';
import { Contacts, LeadEmails } from './resources/contacts.ts';
import { Deals } from './resources/deals.ts';
import { Orders } from './resources/orders.ts';
import { Bookings } from './resources/bookings.ts';
import { Broadcasts } from './resources/broadcasts.ts';
import { ContactStages } from './resources/contactStages.ts';
import { Inbox } from './resources/inbox.ts';
import { Products } from './resources/products.ts';
import { Shop } from './resources/shop.ts';
import { Domains } from './resources/domains.ts';
import { Exports } from './resources/exports.ts';
import { FormFiles } from './resources/formFiles.ts';
import { Push } from './resources/push.ts';
import { Inventory } from './resources/inventory.ts';
import { Links } from './resources/links.ts';
import { Mail } from './resources/mail.ts';
import { Pages } from './resources/pages.ts';
import { Sites } from './resources/sites.ts';
import { Crm, Tasks } from './resources/tasks.ts';
import { Leads } from './resources/leads.ts';
import { TeamResource } from './resources/team.ts';
import { Transfers } from './resources/transfers.ts';
import { Webhooks } from './resources/webhooks.ts';
import type { Brand, IsoDateTime, KeyAccess, Permission } from './types.ts';
import { verifyWebhook } from './webhooks-verify.ts';
export { BASE_URLS, VERSION, siteMeta } from './base.ts';
export type { MetaDocument, SiteMeta, ZixipOptions } from './base.ts';
/** `GET /key`: the API key making the request and its workspace. */
export interface WhoAmI {
    key: {
        id: string;
        name: string;
        prefix: string;
        access: KeyAccess;
        permissions: Permission[];
        expiresAt: IsoDateTime | null;
        /** Websites whose pages may use it; empty for anywhere. */
        allowedOrigins: string[];
    };
    org: {
        id: string;
        name: string;
        handle: string;
        brand: Brand;
    };
}
/** A counted resource on {@link Zixip.usage}. */
export type UsageResource = 'links' | 'qr_codes' | 'pages' | 'forms' | 'contacts' | 'products' | 'sites' | 'site_storage_mb' | 'custom_domains' | 'team_seats' | 'emails_this_month' | 'visits_this_month';
export interface ResourceUsage {
    used: number;
    /** null: no practical limit. */
    limit: number | null;
    remaining: number | null;
    percent_used: number | null;
    /** Monthly quotas: when the count starts again (ISO date). */
    resets_on?: string;
    /** Visits: nothing stops past the limit; the owner is offered more. */
    soft_limit?: true;
}
/** `GET /orgs/{orgId}/usage`: the plan, what it includes and how much is used. */
export interface Usage {
    /**
     * The plan. Billing details (price, period, status) only for whoever sees the Plan tab (for a
     * key, the person who made it); others get `billing_details: 'owner_only'`.
     */
    plan: {
        code: string;
        name: string;
        /** `subscription`: paid; `grant`: given another way; `free`: the base plan. */
        source: 'subscription' | 'grant' | 'free';
        status: string | null;
        billing_period: 'monthly' | 'yearly' | null;
        price_usd_per_month: number | null;
        current_period_start: IsoDateTime | null;
        current_period_end: IsoDateTime | null;
        cancels_at_period_end: boolean;
    } | {
        code: string;
        name: string;
        billing_details: 'owner_only';
    };
    features: {
        publish_sites: boolean;
        custom_domains: boolean;
        crm: boolean;
        send_email: boolean;
        webhooks: boolean;
        /** The REST API, SDK and CLI with a key (every plan since 2026-12-11). */
        api_keys: boolean;
        password_links: boolean;
        premium_link_names: boolean;
        remove_zixip_branding: boolean;
        link_routing: string[];
        analytics: {
            level: string;
            history_days: number;
        };
        ai_access: string;
    };
    usage: Record<UsageResource, ResourceUsage>;
    /** At 80% of their limit or more, fullest first. */
    near_limit: UsageResource[];
    /** Over their limit (after a downgrade): nothing more can be added. */
    over_limit: UsageResource[];
    /** The next plan up and what it adds; null on the top plan. */
    upgrade: {
        plan: string;
        name: string;
        price_usd_per_month: {
            monthly: number;
            yearly: number;
        };
        raises: Partial<Record<UsageResource, number | 'no limit'>>;
        adds: string[];
    } | null;
    /** Checkout for the next plan up, ending on a "done" screen; null on the top plan or for non-owners. */
    upgrade_url: string | null;
    /** Add-ons on sale for this workspace ([] on Free); `buy_url` adds a unit (owners only). */
    add_ons: {
        name: string;
        adds: number;
        usd_per_month: number;
        units: number;
        buy_url: string | null;
    }[];
    /** Where an owner changes the plan, or null. */
    manage_plan_url: string | null;
}
/**
 * The Zixip API client.
 *
 * @example
 * import { Zixip } from '@zixip/sdk';
 *
 * const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });
 * const { id } = await zixip.contacts.create({ name: 'Ana Díaz', email: 'ana@example.com' });
 * await zixip.contacts.followUp(id, { title: 'Send the quote', dueAt: new Date(Date.now() + 86_400_000) });
 */
export declare class Zixip {
    #private;
    /** Verifies a webhook delivery (also exported as `verifyWebhook`). */
    static readonly verifyWebhook: typeof verifyWebhook;
    /**
     * A client for the hosted site this page is on, configured from its meta tags: no key needed.
     * The site's own origin is its credential for lead capture (`leads.capture`, and
     * `Zixip.attachForms()` uses it on its own); everything else needs a key. Throws outside a
     * Zixip-hosted page.
     * @example
     * const zixip = Zixip.forSite();
     * await zixip.leads.capture({ email: 'ana@example.com', message: 'Hi!' });
     */
    static forSite(options?: Omit<ZixipOptions, 'apiKey' | 'baseUrl' | 'brand'> & {
        document?: MetaDocument;
    }): Zixip;
    /** The hosted site this page is on (from its meta tags), or null. */
    static readonly siteMeta: typeof siteMeta;
    /** CRM contacts, their notes, logged activities and emails. */
    readonly contacts: Contacts;
    /** CRM tasks and follow-ups. */
    readonly tasks: Tasks;
    /** Lead capture from website forms (works with a publishable key). */
    readonly leads: Leads;
    /** CRM deals and the pipeline. */
    readonly deals: Deals;
    /** Inventory: products with prices and stock (menus, sites and QR labels use them). */
    readonly products: Products;
    /** Sales: orders placed on shop pages and site carts (handed over, or paid online). */
    readonly orders: Orders;
    /** How you sell: online payment (your own Stripe), delivery, pickup and coupons. */
    readonly shop: Shop;
    /** Bookings: appointments from booking blocks and sites, and the services, staff and hours. */
    readonly bookings: Bookings;
    /** Newsletters to subscribed contacts: drafts, audiences, tests, sending and their results. */
    readonly broadcasts: Broadcasts;
    /** The pipeline's stages: rename, reorder, add and archive. */
    readonly contactStages: ContactStages;
    /** The shared inbox: form messages, email replies and bookings, assigned and done/open. */
    readonly inbox: Inbox;
    /** CRM-wide lookups (teammates who can own work). */
    readonly crm: Crm;
    /** New-lead email notifications. */
    readonly leadEmails: LeadEmails;
    /** CRM email: usage and sender domains (sending is `contacts.emails`). */
    readonly mail: Mail;
    /** Short links, QR codes, routing and names. */
    readonly links: Links;
    /** Pages, their versions, stats and form responses. */
    readonly pages: Pages;
    /** Image and PDF uploads for pages. */
    readonly assets: Assets;
    /** Hosted sites: deploy HTML/CSS/JS, versions, rollback and stats. */
    readonly sites: Sites;
    /** Scan analytics. */
    readonly analytics: Analytics;
    /** Domains and custom domains (for links, a page or a site). */
    readonly domains: Domains;
    /** Webhook endpoints and deliveries. */
    readonly webhooks: Webhooks;
    /** API keys (signed-in session only). */
    readonly apiKeys: ApiKeys;
    /** Members, invitations and the invite link. */
    readonly team: TeamResource;
    /** Plan and subscription (signed-in session only). */
    readonly billing: Billing;
    /** Sending tags to another workspace (signed-in session only). */
    readonly transfers: Transfers;
    /** Claiming Untura tags into a workspace (signed-in session only). */
    readonly claims: Claims;
    /** An Untura partner's tag inventory. */
    readonly inventory: Inventory;
    /** The whole workspace as one ZIP (CSV and JSON). */
    readonly exports: Exports;
    /** Files and signatures sent with form answers: signed, short-lived links. */
    readonly formFiles: FormFiles;
    /** This person's push notifications and devices (signed-in session only, ADR-0026). */
    readonly push: Push;
    constructor(options?: ZixipOptions);
    /** The base URL requests go to (no trailing slash). */
    get baseUrl(): string;
    /**
     * The API key in use and its workspace (`GET /key`). Needs an API key.
     * @example const { key, org } = await zixip.whoami(); // key.access: 'read' | 'write'
     */
    whoami(options?: RequestOptions): Promise<WhoAmI>;
    /**
     * The workspace's plan, what it includes and how much of each limit is used (like the MCP's
     * whoami). Any key that can read links can call it.
     * @example
     * const { plan, usage } = await zixip.usage();
     * console.log(plan.name, `${usage.links.used}/${usage.links.limit ?? '∞'} links`);
     */
    usage(options?: RequestOptions): Promise<Usage>;
    /** The workspace id requests target: the `orgId` option, or the API key's (looked up once). */
    orgId(options?: RequestOptions): Promise<string>;
    /** A client for another workspace with the same settings (useful with a session). */
    withOrg(orgId: string): Zixip;
}
/** Same as `new Zixip(options)`. */
export declare function createClient(options?: ZixipOptions): Zixip;

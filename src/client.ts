/**
 * The Zixip API client. One instance per API key (or per signed-in session); it's cheap to
 * create and holds no connections.
 */
import { Records } from './resources/records.ts';
import { WorkspaceClient, workspaceHttp } from './workspace-client.ts';
import { ZixipError } from './errors.ts';
import { type ForSiteOptions, siteClientOptions } from './site-options.ts';
import { type ZixipOptions, siteMeta } from './base.ts';
import type { ClientCore } from './resource.ts';
import { Analytics } from './resources/analytics.ts';
import { ApiKeys } from './resources/apiKeys.ts';
import { Assets } from './resources/assets.ts';
import { Billing } from './resources/billing.ts';
import { Claims } from './resources/claims.ts';
import { LeadEmails } from './resources/contacts.ts';
import { Orders } from './resources/orders.ts';
import { Bookings } from './resources/bookings.ts';
import { Broadcasts } from './resources/broadcasts.ts';
import { Products } from './resources/products.ts';
import { Shop } from './resources/shop.ts';
import { Domains } from './resources/domains.ts';
import { Exports } from './resources/exports.ts';
import { FormFiles } from './resources/formFiles.ts';
import { Push } from './resources/push.ts';
import { Inventory } from './resources/inventory.ts';
import { Mail } from './resources/mail.ts';
import { Sites } from './resources/sites.ts';
import { TeamResource } from './resources/team.ts';
import { Transfers } from './resources/transfers.ts';
import { Webhooks } from './resources/webhooks.ts';
import type { Brand, IsoDateTime, KeyAccess, Permission } from './types.ts';
/** Load the verifier only on the server path that receives a delivery. */
export const verifyWebhook: typeof import('./webhooks-verify.ts').verifyWebhook = async (options) =>
  (await import('./webhooks-verify.ts')).verifyWebhook(options);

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
  org: { id: string; name: string; handle: string; brand: Brand };
}

/** A counted resource on {@link Zixip.usage}. */
export type UsageResource =
  | 'links'
  | 'qr_codes'
  | 'pages'
  | 'forms'
  | 'contacts'
  | 'products'
  | 'sites'
  | 'site_storage_mb'
  | 'custom_domains'
  | 'team_seats'
  | 'emails_this_month'
  /** Distinct customers active across all public sites in this workspace this month. */
  | 'active_customers_this_month'
  | 'visits_this_month'
  /** The busiest website's views by people this month, against the per-site cap (Free). */
  | 'busiest_site_views_this_month';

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
  plan:
    | {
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
      }
    | { code: string; name: string; billing_details: 'owner_only' };
  features: {
    publish_sites: boolean;
    /** Google Tag Manager on sites (Analytics, Ads, Meta Pixel); paid plans. */
    tag_manager: boolean;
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
    analytics: { level: string; history_days: number };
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
    price_usd_per_month: { monthly: number; yearly: number };
    raises: Partial<Record<UsageResource, number | 'no limit'>>;
    adds: string[];
  } | null;
  /** Checkout for the next plan up, ending on a "done" screen; null on the top plan or for non-owners. */
  upgrade_url: string | null;
  /** Add-ons on sale for this workspace ([] on Free); `buy_url` opens owner confirmation for one unit. */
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
export class Zixip extends WorkspaceClient {
  /** Verifies a webhook delivery (also exported as `verifyWebhook`). */
  static readonly verifyWebhook = verifyWebhook;

  /**
   * A client for the hosted site this page is on, configured from its meta tags: no key needed.
   * The site's own origin is its credential for lead capture (`leads.capture`, and
   * `Zixip.attachForms()` uses it on its own); everything else needs a key. On a private site
   * that declares access (`deploy … access: ['lead:read']`) the client acts as the signed-in
   * member instead, with their own permissions: see {@link Zixip.me}. Throws outside a
   * Zixip-hosted page.
   * @example
   * const zixip = Zixip.forSite();
   * await zixip.leads.capture({ email: 'ana@example.com', message: 'Hi!' });
   * @example
   * // On a private site deployed with access: ['lead:read']
   * const me = await zixip.me(); // { name, role, orgId, workspace, can: ['lead:read'] }
   * const { data: contacts } = await zixip.contacts.list({ limit: 50 });
   */
  static forSite(options: ForSiteOptions = {}): Zixip {
    const config = siteClientOptions(options);
    if (!config) {
      throw new ZixipError({
        code: 'not_a_site',
        message: 'Zixip.forSite() requires a Zixip-hosted site',
      });
    }
    return new Zixip(config);
  }

  /** The hosted site this page is on (from its meta tags), or null. */
  static readonly siteMeta = siteMeta;

  readonly #options: ZixipOptions;
  // ── Resources ───────────────────────────────────────────────────────────────────────────────
  // To add one: write `src/resources/<name>.ts` (a class extending APIResource), add a field
  // here, e.g. `readonly invoices: Invoices;` + `this.invoices = new Invoices(core);` below, and
  // export the file from `src/index.ts`.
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
  /** New-lead email notifications. */
  readonly leadEmails: LeadEmails;
  /** CRM email: usage and sender domains (sending is `contacts.emails`). */
  readonly mail: Mail;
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
  declare readonly records: Records;

  constructor(options: ZixipOptions = {}) {
    const http = workspaceHttp(options);
    super(options, http, Records);
    this.#options = { ...options };
    const core: ClientCore = { http, orgId: (o) => this.orgId(o) };
    this.products = new Products(core);
    this.orders = new Orders(core);
    this.shop = new Shop(core);
    this.bookings = new Bookings(core);
    this.broadcasts = new Broadcasts(core);
    this.leadEmails = new LeadEmails(core);
    this.mail = new Mail(core);
    this.assets = new Assets(core);
    this.sites = new Sites(core);
    this.analytics = new Analytics(core);
    this.domains = new Domains(core);
    this.webhooks = new Webhooks(core);
    this.apiKeys = new ApiKeys(core);
    this.team = new TeamResource(core);
    this.billing = new Billing(core);
    this.transfers = new Transfers(core);
    this.exports = new Exports(core);
    this.formFiles = new FormFiles(core);
    this.push = new Push(core);
    this.claims = new Claims(core);
    this.inventory = new Inventory(core);
  }

  /** A client for another workspace with the same settings (useful with a session). */
  withOrg(orgId: string): Zixip {
    return new Zixip({ ...this.#options, orgId });
  }
}

/** Same as `new Zixip(options)`. */
export function createClient(options: ZixipOptions = {}): Zixip {
  return new Zixip(options);
}

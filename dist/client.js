/**
 * The Zixip API client. One instance per API key (or per signed-in session); it's cheap to
 * create and holds no connections.
 */
import { ZixipError } from './errors.js';
import { siteMeta } from './base.js';
import { httpClientFor } from './http.js';
import { Analytics } from './resources/analytics.js';
import { ApiKeys } from './resources/apiKeys.js';
import { Assets } from './resources/assets.js';
import { Billing } from './resources/billing.js';
import { Claims } from './resources/claims.js';
import { Contacts, LeadEmails } from './resources/contacts.js';
import { Deals } from './resources/deals.js';
import { Orders } from './resources/orders.js';
import { Bookings } from './resources/bookings.js';
import { Broadcasts } from './resources/broadcasts.js';
import { ContactStages } from './resources/contactStages.js';
import { Inbox } from './resources/inbox.js';
import { Products } from './resources/products.js';
import { Shop } from './resources/shop.js';
import { Domains } from './resources/domains.js';
import { Exports } from './resources/exports.js';
import { FormFiles } from './resources/formFiles.js';
import { Push } from './resources/push.js';
import { Inventory } from './resources/inventory.js';
import { Links } from './resources/links.js';
import { Mail } from './resources/mail.js';
import { Pages } from './resources/pages.js';
import { Sites } from './resources/sites.js';
import { Crm, Tasks } from './resources/tasks.js';
import { Leads } from './resources/leads.js';
import { TeamResource } from './resources/team.js';
import { Transfers } from './resources/transfers.js';
import { Webhooks } from './resources/webhooks.js';
import { verifyWebhook } from './webhooks-verify.js';
export { BASE_URLS, VERSION, siteMeta } from './base.js';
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
export class Zixip {
    /** Verifies a webhook delivery (also exported as `verifyWebhook`). */
    static verifyWebhook = verifyWebhook;
    /**
     * A client for the hosted site this page is on, configured from its meta tags: no key needed.
     * The site's own origin is its credential for lead capture (`leads.capture`, and
     * `Zixip.attachForms()` uses it on its own); everything else needs a key. Throws outside a
     * Zixip-hosted page.
     * @example
     * const zixip = Zixip.forSite();
     * await zixip.leads.capture({ email: 'ana@example.com', message: 'Hi!' });
     */
    static forSite(options = {}) {
        const { document: doc, ...rest } = options;
        const meta = siteMeta(doc);
        if (!meta) {
            throw new ZixipError({
                code: 'not_a_site',
                message: 'Zixip.forSite() runs on a Zixip-hosted site (its pages carry <meta name="zixip-site"> and <meta name="zixip-api">)',
            });
        }
        return new Zixip({ ...rest, baseUrl: meta.apiUrl });
    }
    /** The hosted site this page is on (from its meta tags), or null. */
    static siteMeta = siteMeta;
    #options;
    #http;
    #orgId;
    // ── Resources ───────────────────────────────────────────────────────────────────────────────
    // To add one: write `src/resources/<name>.ts` (a class extending APIResource), add a field
    // here, e.g. `readonly invoices: Invoices;` + `this.invoices = new Invoices(core);` below, and
    // export the file from `src/index.ts`.
    /** CRM contacts, their notes, logged activities and emails. */
    contacts;
    /** CRM tasks and follow-ups. */
    tasks;
    /** Lead capture from website forms (works with a publishable key). */
    leads;
    /** CRM deals and the pipeline. */
    deals;
    /** Inventory: products with prices and stock (menus, sites and QR labels use them). */
    products;
    /** Sales: orders placed on shop pages and site carts (handed over, or paid online). */
    orders;
    /** How you sell: online payment (your own Stripe), delivery, pickup and coupons. */
    shop;
    /** Bookings: appointments from booking blocks and sites, and the services, staff and hours. */
    bookings;
    /** Newsletters to subscribed contacts: drafts, audiences, tests, sending and their results. */
    broadcasts;
    /** The pipeline's stages: rename, reorder, add and archive. */
    contactStages;
    /** The shared inbox: form messages, email replies and bookings, assigned and done/open. */
    inbox;
    /** CRM-wide lookups (teammates who can own work). */
    crm;
    /** New-lead email notifications. */
    leadEmails;
    /** CRM email: usage and sender domains (sending is `contacts.emails`). */
    mail;
    /** Short links, QR codes, routing and names. */
    links;
    /** Pages, their versions, stats and form responses. */
    pages;
    /** Image and PDF uploads for pages. */
    assets;
    /** Hosted sites: deploy HTML/CSS/JS, versions, rollback and stats. */
    sites;
    /** Scan analytics. */
    analytics;
    /** Domains and custom domains (for links, a page or a site). */
    domains;
    /** Webhook endpoints and deliveries. */
    webhooks;
    /** API keys (signed-in session only). */
    apiKeys;
    /** Members, invitations and the invite link. */
    team;
    /** Plan and subscription (signed-in session only). */
    billing;
    /** Sending tags to another workspace (signed-in session only). */
    transfers;
    /** Claiming Untura tags into a workspace (signed-in session only). */
    claims;
    /** An Untura partner's tag inventory. */
    inventory;
    /** The whole workspace as one ZIP (CSV and JSON). */
    exports;
    /** Files and signatures sent with form answers: signed, short-lived links. */
    formFiles;
    /** This person's push notifications and devices (signed-in session only, ADR-0026). */
    push;
    constructor(options = {}) {
        this.#options = { ...options };
        this.#http = httpClientFor(options);
        if (options.orgId)
            this.#orgId = Promise.resolve(options.orgId);
        const core = { http: this.#http, orgId: (o) => this.#resolveOrgId(o) };
        this.contacts = new Contacts(core);
        this.tasks = new Tasks(core);
        this.leads = new Leads(core);
        this.deals = new Deals(core);
        this.products = new Products(core);
        this.orders = new Orders(core);
        this.shop = new Shop(core);
        this.bookings = new Bookings(core);
        this.broadcasts = new Broadcasts(core);
        this.contactStages = new ContactStages(core);
        this.inbox = new Inbox(core);
        this.crm = new Crm(core);
        this.leadEmails = new LeadEmails(core);
        this.mail = new Mail(core);
        this.links = new Links(core);
        this.pages = new Pages(core);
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
    /** The base URL requests go to (no trailing slash). */
    get baseUrl() {
        return this.#http.config.baseUrl;
    }
    /**
     * The API key in use and its workspace (`GET /key`). Needs an API key.
     * @example const { key, org } = await zixip.whoami(); // key.access: 'read' | 'write'
     */
    async whoami(options) {
        const me = await this.#http.request({ method: 'GET', path: '/key' }, options);
        this.#orgId ??= Promise.resolve(me.org.id);
        return me;
    }
    /**
     * The workspace's plan, what it includes and how much of each limit is used (like the MCP's
     * whoami). Any key that can read links can call it.
     * @example
     * const { plan, usage } = await zixip.usage();
     * console.log(plan.name, `${usage.links.used}/${usage.links.limit ?? '∞'} links`);
     */
    async usage(options) {
        const orgId = await this.#resolveOrgId(options);
        return this.#http.request({ method: 'GET', path: `/orgs/${encodeURIComponent(orgId)}/usage` }, options);
    }
    /** The workspace id requests target: the `orgId` option, or the API key's (looked up once). */
    orgId(options) {
        return this.#resolveOrgId(options);
    }
    /** A client for another workspace with the same settings (useful with a session). */
    withOrg(orgId) {
        return new Zixip({ ...this.#options, orgId });
    }
    #resolveOrgId(options) {
        if (this.#orgId)
            return this.#orgId;
        if (!this.#options.apiKey) {
            return Promise.reject(new ZixipError({
                code: 'missing_org_id',
                message: 'Pass `orgId` when using a session instead of an API key',
            }));
        }
        const lookup = this.#http
            .request({ method: 'GET', path: '/key' }, { signal: options?.signal })
            .then((me) => me.org.id);
        this.#orgId = lookup;
        // A failed lookup isn't cached: the next request tries again.
        lookup.catch(() => {
            if (this.#orgId === lookup)
                this.#orgId = undefined;
        });
        return lookup;
    }
}
/** Same as `new Zixip(options)`. */
export function createClient(options = {}) {
    return new Zixip(options);
}
//# sourceMappingURL=client.js.map
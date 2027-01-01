/** Shared transport and resources. A hosted tool can load just this part of the SDK. */
import { ZixipError } from './errors.ts';
import { checkSiteOptions } from './site-options.ts';
import type { ZixipOptions } from './base.ts';
import type { Usage, WhoAmI } from './client.ts';
import { type SiteMember, SiteMemberHttpClient } from './site-member.ts';
import { type HttpClient, type RequestOptions, httpClientFor } from './http.ts';
import type { ClientCore } from './resource.ts';
import { Contacts } from './resources/contacts.ts';
import { MemberRecords } from './resources/records.ts';
import { Deals } from './resources/deals.ts';
import { ContactStages } from './resources/contactStages.ts';
import { Inbox } from './resources/inbox.ts';
import { Links } from './resources/links.ts';
import { Pages } from './resources/pages.ts';
import { Crm, Tasks } from './resources/tasks.ts';
import { Leads } from './resources/leads.ts';

export function workspaceHttp(options: ZixipOptions) {
  if (options.siteAccess) checkSiteOptions(options);
  const http = httpClientFor(options);
  return options.siteAccess
    ? new SiteMemberHttpClient(http, options.siteAccess, options.siteVersion)
    : http;
}

/** Shared by the full SDK and the private site browser module. Permissions come from the server. */
export class WorkspaceClient {
  readonly #http: HttpClient;
  #orgId: Promise<string> | undefined;

  /** CRM contacts, their notes, logged activities and emails. */
  readonly contacts: Contacts;
  /** CRM tasks and follow-ups. */
  readonly tasks: Tasks;
  /** Lead capture from website forms (works with a publishable key). */
  readonly leads: Leads;
  /** CRM deals and the pipeline. */
  readonly deals: Deals;
  /** Versioned private records. A member tool can access only assigned records. */
  readonly records: MemberRecords;
  /** The pipeline's stages: rename, reorder, add and archive. */
  readonly contactStages: ContactStages;
  /** The shared inbox: form messages, email replies and bookings, assigned and done/open. */
  readonly inbox: Inbox;
  /** CRM-wide lookups (teammates who can own work). */
  readonly crm: Crm;
  /** Short links, QR codes, routing and names. */
  readonly links: Links;
  /** Pages, their versions, stats and form responses. */
  readonly pages: Pages;

  constructor(
    options: ZixipOptions = {},
    http = workspaceHttp(options),
    RecordResource: typeof MemberRecords = MemberRecords,
  ) {
    this.#http = http;
    if (options.orgId) this.#orgId = Promise.resolve(options.orgId);
    const core: ClientCore = { http, orgId: (o) => this.#resolveOrgId(o) };
    this.contacts = new Contacts(core);
    this.tasks = new Tasks(core);
    this.leads = new Leads(core);
    this.deals = new Deals(core);
    this.records = new RecordResource(core);
    this.contactStages = new ContactStages(core);
    this.inbox = new Inbox(core);
    this.crm = new Crm(core);
    this.links = new Links(core);
    this.pages = new Pages(core);
  }

  /** The base URL requests go to (no trailing slash). */
  get baseUrl(): string {
    return this.#http.config.baseUrl;
  }

  /** The same marker the browser core uses for attachData. Keys never qualify. */
  get [Symbol.for('zixip.siteMember')](): boolean {
    return (
      this.#http instanceof SiteMemberHttpClient &&
      this.#http.access.size > 0 &&
      !this.#http.config.apiKey
    );
  }

  /**
   * The API key in use and its workspace (`GET /key`). Needs an API key.
   * @example const { key, org } = await zixip.whoami(); // key.access: 'read' | 'write'
   */
  async whoami(options?: RequestOptions): Promise<WhoAmI> {
    const me = await this.#http.request<WhoAmI>({ method: 'GET', path: '/key' }, options);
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
  async usage(options?: RequestOptions): Promise<Usage> {
    const orgId = await this.#resolveOrgId(options);
    return this.#http.request<Usage>(
      { method: 'GET', path: `/orgs/${encodeURIComponent(orgId)}/usage` },
      options,
    );
  }

  /**
   * The signed-in member a private site's code acts as (`Zixip.forSite()` on a site that declares
   * access): name, role, workspace and `can`, what this page may do as them. Use it to greet them
   * and hide what they can't do.
   * @example
   * const me = await zixip.me();
   * if (!me.can.includes('lead:read')) showNoAccess();
   */
  async me(options?: RequestOptions): Promise<SiteMember> {
    if (!(this.#http instanceof SiteMemberHttpClient)) {
      throw new ZixipError({
        code: 'not_a_site_member',
        message:
          'zixip.me() works on a private site that declares access (Zixip.forSite()); with a key use whoami()',
      });
    }
    const res = await this.#http.request<{ me: SiteMember }>(
      { method: 'GET', path: '/me' },
      options,
    );
    this.#orgId ??= Promise.resolve(res.me.orgId);
    return res.me;
  }

  /** The workspace id requests target: the `orgId` option, or the API key's (looked up once). */
  orgId(options?: RequestOptions): Promise<string> {
    return this.#resolveOrgId(options);
  }

  #resolveOrgId(options?: RequestOptions): Promise<string> {
    if (this.#orgId) return this.#orgId;

    const member = this.#http instanceof SiteMemberHttpClient;
    if (!member && !this.#http.config.apiKey) {
      return Promise.reject(
        new ZixipError({
          code: 'missing_org_id',
          message: 'Pass `orgId` when using a session instead of an API key',
        }),
      );
    }
    const opts = { signal: options?.signal };
    const lookup = member
      ? this.me(opts).then((me) => me.orgId)
      : this.whoami(opts).then((me) => me.org.id);
    this.#orgId = lookup;
    // A failed lookup isn't cached: the next request tries again.
    lookup.catch(() => {
      if (this.#orgId === lookup) this.#orgId = undefined;
    });
    return lookup;
  }
}

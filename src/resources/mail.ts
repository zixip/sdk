/**
 * CRM email: one-to-one email from the team to a contact, their replies (threaded onto the
 * contact's timeline), and the domains a workspace sends from.
 *
 * Sending is queued: `contacts.emails.send` answers at once with the email `queued`, and it goes
 * out within seconds. Without a verified sender domain, mail goes from the shared address
 * (`MailSettings.defaultFrom`); replies always come back to the CRM. Reading needs `lead:read`,
 * sending `lead:write` (a write key), sender domains `integration:manage` (write keys have it).
 */
import { type RequestOptions, type RequestSpec, path } from '../http.ts';
import { APIResource, type ClientCore } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';

export type EmailDirection = 'out' | 'in';

/**
 * `unconfirmed` means submission started and acceptance is unknown. Automatic resending is disabled.
 * `queued` → `sent` → `delivered` for outgoing mail; `bounced` and `complained` when the
 * recipient's server or the person refused it; `failed` when it couldn't be sent (`error` says
 * why); `received` for a contact's reply.
 */
export type EmailStatus =
  | 'queued'
  | 'unconfirmed'
  | 'sent'
  | 'delivered'
  | 'bounced'
  | 'complained'
  | 'failed'
  | 'received';

/** One email to or from a contact. */
export interface EmailView {
  id: string;
  /** `out`: the team sent it; `in`: a reply from the contact. */
  direction: EmailDirection;
  status: EmailStatus;
  /** `"Ana Ríos at Café Luna" <cafeluna@mail.zixip.com>` for outgoing mail. */
  from: string;
  to: string;
  subject: string;
  /** Plain text. */
  body: string;
  /** The newsletter this was one copy of (`zixip.broadcasts`); null for one-to-one email. */
  broadcastId: string | null;
  /** Present for an automatic acknowledgment approved in the workspace's email settings. */
  flowEvent?: MailFlowEvent;
  /** The email this one answers. */
  inReplyToId: string | null;
  /** The teammate who sent it (outgoing mail sent by a person); null otherwise. */
  sentBy: { id: string; name: string | null; email: string } | null;
  /** Why a failed message could not be delivered. */
  error:
    | 'suppressed'
    | 'unsafe_link'
    | 'sender_domain_unverified'
    | 'unconfirmed_timeout'
    | 'flow_cancelled'
    | 'failed'
    | (string & {})
    | null;
  sentAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

export interface SendEmailInput {
  /** Refuse delivery if the saved address changed after you opened the contact. */
  expectedEmail?: string;
  /** Up to 200 characters. */
  subject: string;
  /** Plain text, up to 20,000 characters. Links become clickable; it's sent as text and HTML. */
  body: string;
  /**
   * The address to send from: `{anything}@{a verified sender domain}`. Default: the workspace's
   * shared address (`MailSettings.defaultFrom`).
   */
  from?: string;
  /** The name recipients see (up to 80). Default: "{your name} at {workspace}". */
  fromName?: string;
  /** An open follow-up this email finishes. */
  completeTaskId?: string;
  /** The email this one answers (keeps the thread together). One of this contact's emails. */
  inReplyToId?: string;
}

export type MailDomainStatus = 'pending' | 'verified' | 'failed';

/** A DNS record to publish at the domain's DNS host. */
export interface MailDnsRecord {
  type: 'CNAME' | 'TXT' | 'MX';
  /** e.g. `abc123._domainkey.cafeluna.com`. */
  name: string;
  /** e.g. `abc123.dkim.amazonses.com`. */
  value: string;
  /** MX records only (`10`). */
  priority?: number;
  /**
   * `ownership` (the workspace TXT), `dkim` (three CNAMEs), `bounce` (an MX and an SPF TXT on
   * `zixip-bounce.{domain}`) or `dmarc` (a starting policy, only when the domain has none).
   */
  purpose?: 'ownership' | 'dkim' | 'bounce' | 'dmarc';
  /** Recommended for inbox placement, not needed to send: the bounce and DMARC records. */
  optional?: boolean;
}

/** A domain the workspace sends from. */
export interface MailDomain {
  id: string;
  domain: string;
  status: MailDomainStatus;
  /**
   * The DNS records still to publish: the ownership TXT and the DKIM CNAMEs (required), and the
   * bounce domain and DMARC records (`optional`, dropped once they're in place).
   */
  records: MailDnsRecord[];
  verifiedAt: IsoDateTime | null;
  lastCheckedAt: IsoDateTime | null;
}

/** What `mail.domains.add` answers: the new domain and the records to publish. */
export type MailDomainAdded = Pick<MailDomain, 'id' | 'domain' | 'status' | 'records'>;

/** `GET /orgs/{org}/mail`. */
export interface MailSettings {
  usage: {
    /** Emails sent (or queued) this calendar month, UTC. */
    sentThisMonth: number;
    /** The plan's monthly allowance (`mail.monthly_max`). */
    monthlyMax: number;
    domains: number;
    /** Sender domains the plan allows (`mail.domains.max`). */
    domainsMax: number;
  };
  /** Where mail comes from without a verified domain, e.g. `cafeluna@mail.zixip.com`. */
  defaultFrom: string;
  /** The name the caller's emails carry by default ("Ana at Café Luna"). */
  defaultFromName: string;
  domains: MailDomain[];
  /** Email is set up on this server; when false, sending is a `PermissionError` (`mail_not_configured`). */
  enabled: boolean;
  /** The caller may add and remove sender domains (`integration:manage`). */
  canManage: boolean;
}

/**
 * `zixip.contacts.emails`: email a contact and read the thread.
 *
 * Not an `APIResource`: its public `send` would shadow the base class's request helper.
 */
export class ContactEmails {
  readonly #core: ClientCore;

  constructor(core: ClientCore) {
    this.#core = core;
  }

  async #request<T>(spec: RequestSpec, options?: RequestOptions): Promise<T> {
    const orgId = await this.#core.orgId(options);
    return this.#core.http.request<T>(
      { ...spec, path: `/orgs/${encodeURIComponent(orgId)}${spec.path}` },
      options,
    );
  }

  /**
   * The contact's emails, both ways, newest first (up to 100).
   * @example const thread = await zixip.contacts.emails.list(contactId);
   */
  async list(contactId: string, options?: RequestOptions): Promise<EmailView[]> {
    const res = await this.#request<{ emails: EmailView[] }>(
      { method: 'GET', path: path`/contacts/${contactId}/emails` },
      options,
    );
    return res.emails;
  }

  /**
   * Emails a contact at their address. Resolves to the email, `queued`; it goes out within
   * seconds and lands on the contact's timeline (a first touch moves a `new` contact to
   * `contacted`). Their reply comes back to the same thread.
   *
   * Not retried after a network error or 5xx (it could send twice). Throws `ValidationError`
   * (`error.field`: `to` when the contact has no email, `from` for an unverified domain),
   * `ConflictError` with `error.reason` `bounce` or `complaint` when the address is suppressed,
   * `LimitReachedError` for the monthly allowance or the hourly cap, and `PermissionError` with
   * `error.reason === 'mail_not_configured'` when email isn't set up.
   * @example
   * await zixip.contacts.emails.send(contactId, {
   *   subject: 'Your quote',
   *   body: 'Hi Omar,\n\nHere it is: https://cafeluna.com/quote\n\nAna',
   *   completeTaskId: task.id,
   * });
   */
  async send(
    contactId: string,
    input: SendEmailInput,
    options?: RequestOptions,
  ): Promise<EmailView> {
    const res = await this.#request<{ email: EmailView }>(
      { method: 'POST', path: path`/contacts/${contactId}/emails`, body: input },
      options,
    );
    return res.email;
  }

  /** Answers one of the contact's emails: `send(contactId, { ...input, inReplyToId: emailId })`. */
  reply(
    contactId: string,
    emailId: string,
    input: Omit<SendEmailInput, 'inReplyToId'>,
    options?: RequestOptions,
  ): Promise<EmailView> {
    return this.send(contactId, { ...input, inReplyToId: emailId }, options);
  }
}

/** `zixip.mail.domains`: domains the workspace sends from (ownership TXT plus DKIM CNAMEs). */
export class MailDomains extends APIResource {
  /**
   * Starts verifying a sender domain. Publish all returned DNS `records` at the domain's DNS host,
   * then call {@link MailDomains.check}. Needs `integration:manage`; `mail.domains.max` per plan.
   * @example
   * const { id, records } = await zixip.mail.domains.add('cafeluna.com');
   */
  async add(domain: string, options?: RequestOptions): Promise<MailDomainAdded> {
    const res = await this.orgRequest<{ domain: MailDomainAdded }>(
      { method: 'POST', path: '/mail/domains', body: { domain } },
      options,
    );
    return res.domain;
  }

  /** Checks whether ownership and DKIM records are in place now; resolves to the domain as it is. */
  async check(domainId: string, options?: RequestOptions): Promise<MailDomain> {
    const res = await this.orgRequest<{ domain: MailDomain }>(
      { method: 'POST', path: path`/mail/domains/${domainId}/check` },
      options,
    );
    return res.domain;
  }

  /** Stops sending from a domain. */
  async remove(
    domainId: string,
    options?: RequestOptions,
  ): Promise<{ id: string; domain: string; deleted: true }> {
    const res = await this.orgRequest<{ domain: { id: string; domain: string; deleted: true } }>(
      { method: 'DELETE', path: path`/mail/domains/${domainId}` },
      options,
    );
    return res.domain;
  }
}

export type MailFlowEvent =
  | 'form_received'
  | 'order_received'
  | 'deal_won'
  | 'order_confirmed'
  | 'order_preparing'
  | 'order_ready'
  | 'order_shipped'
  | 'order_delivered'
  | 'order_collected'
  | 'order_cancelled'
  | 'order_return'
  | 'order_payment'
  | 'order_refund';

export interface MailFlowDraftInput {
  subject: string;
  body: string;
  /** A verified sender address. Omit for the shared address. */
  from?: string | null;
  /** Current rule version from list(), or null if the event has no rule yet. */
  version?: string | null;
  /** To replace a pending draft, supply its id from list(). */
  draftId?: string | null;
}

export interface MailFlowDraft extends Required<MailFlowDraftInput> {
  event: MailFlowEvent;
  draftId: string;
  /** Opens the exact draft in the owner's dashboard. The link grants no access. */
  reviewUrl: string;
}

export interface MailFlowSetup {
  flows: { event: MailFlowEvent; enabled: boolean; version: string }[];
  drafts: MailFlowDraft[];
}

/** Owner-authorized setup. The SDK cannot send mail or enable an event through this resource. */
export class MailFlows extends APIResource {
  /** See saved rule status and pending drafts. Requires the workspace owner's write connection. */
  list(options?: RequestOptions): Promise<MailFlowSetup> {
    return this.getJson('/mail/flow-drafts', undefined, options);
  }

  /** Prepare a draft for review. The owner decides whether it should go live. */
  async draft(
    event: MailFlowEvent,
    body: MailFlowDraftInput,
    options?: RequestOptions,
  ): Promise<MailFlowDraft> {
    const res = await this.send<{ draft: MailFlowDraft }>(
      'PUT',
      path`/mail/flow-drafts/${event}`,
      { body },
      options,
    );
    return res.draft;
  }
}

/** `zixip.mail`: CRM email settings and sender domains. */
export class Mail extends APIResource {
  readonly domains = new MailDomains(this.core);
  readonly flows = new MailFlows(this.core);

  /**
   * This month's usage, the default From address and the sender domains.
   * @example const { usage, defaultFrom, enabled } = await zixip.mail.settings();
   */
  settings(options?: RequestOptions): Promise<MailSettings> {
    return this.getJson<MailSettings>('/mail', undefined, options);
  }
}

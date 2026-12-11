/**
 * CRM email: one-to-one email from the team to a contact, their replies (threaded onto the
 * contact's timeline), and the domains a workspace sends from.
 *
 * Sending is queued: `contacts.emails.send` answers at once with the email `queued`, and it goes
 * out within seconds. Without a verified sender domain, mail goes from the shared address
 * (`MailSettings.defaultFrom`); replies always come back to the CRM. Reading needs `lead:read`,
 * sending `lead:write` (a write key), sender domains `integration:manage` (write keys have it).
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/**
 * `zixip.contacts.emails`: email a contact and read the thread.
 *
 * Not an `APIResource`: its public `send` would shadow the base class's request helper.
 */
export class ContactEmails {
    #core;
    constructor(core) {
        this.#core = core;
    }
    async #request(spec, options) {
        const orgId = await this.#core.orgId(options);
        return this.#core.http.request({ ...spec, path: `/orgs/${encodeURIComponent(orgId)}${spec.path}` }, options);
    }
    /**
     * The contact's emails, both ways, newest first (up to 100).
     * @example const thread = await zixip.contacts.emails.list(contactId);
     */
    async list(contactId, options) {
        const res = await this.#request({ method: 'GET', path: path `/contacts/${contactId}/emails` }, options);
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
    async send(contactId, input, options) {
        const res = await this.#request({ method: 'POST', path: path `/contacts/${contactId}/emails`, body: input }, options);
        return res.email;
    }
    /** Answers one of the contact's emails: `send(contactId, { ...input, inReplyToId: emailId })`. */
    reply(contactId, emailId, input, options) {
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
    async add(domain, options) {
        const res = await this.orgRequest({ method: 'POST', path: '/mail/domains', body: { domain } }, options);
        return res.domain;
    }
    /** Checks whether ownership and DKIM records are in place now; resolves to the domain as it is. */
    async check(domainId, options) {
        const res = await this.orgRequest({ method: 'POST', path: path `/mail/domains/${domainId}/check` }, options);
        return res.domain;
    }
    /** Stops sending from a domain. */
    async remove(domainId, options) {
        const res = await this.orgRequest({ method: 'DELETE', path: path `/mail/domains/${domainId}` }, options);
        return res.domain;
    }
}
/** `zixip.mail`: CRM email settings and sender domains. */
export class Mail extends APIResource {
    domains = new MailDomains(this.core);
    /**
     * This month's usage, the default From address and the sender domains.
     * @example const { usage, defaultFrom, enabled } = await zixip.mail.settings();
     */
    settings(options) {
        return this.getJson('/mail', undefined, options);
    }
}
//# sourceMappingURL=mail.js.map
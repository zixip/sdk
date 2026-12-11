/**
 * The CRM's contacts: the people behind form answers, card exchanges, imports and manual entries.
 * Needs an API key with `lead:read` to read and `lead:write` (a write key) to change; the CSV
 * export needs `lead:export`, which only signed-in owners and admins have.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
import { toIso } from '../types.js';
import { ContactEmails } from './mail.js';
function contactQuery(filter) {
    return { ...filter, from: toIso(filter.from), to: toIso(filter.to) };
}
/** `zixip.contacts.notes`: notes (and logged activities) on a contact's timeline. */
export class ContactNotes extends APIResource {
    /**
     * Adds a note to a contact's timeline. Resolves to the contact's id.
     * @example await zixip.contacts.notes.add(contactId, 'Wants a quote for 200 cards');
     */
    async add(contactId, body, options) {
        const res = await this.send('POST', path `/contacts/${contactId}/notes`, { body: { body } }, options);
        return res.contact;
    }
    /** Rewrites a note or logged activity (its author, or anyone with `member:manage`). */
    async edit(contactId, noteId, body, options) {
        const res = await this.send('PUT', path `/contacts/${contactId}/notes/${noteId}`, { body: { body } }, options);
        return res.note;
    }
    /** Deletes a note or logged activity. */
    async delete(contactId, noteId, options) {
        const res = await this.send('DELETE', path `/contacts/${contactId}/notes/${noteId}`, {}, options);
        return res.note;
    }
}
/** `zixip.contacts.activities`: calls, emails, meetings, messages and visits the team logs. */
export class ContactActivities extends APIResource {
    /**
     * Logs a touch on a contact's timeline. It can finish an open task and schedule the next
     * follow-up in the same step; a first touch moves a `new` contact to `contacted`.
     * @example
     * await zixip.contacts.activities.log(contactId, {
     *   type: 'call',
     *   body: 'No answer',
     *   outcome: 'Left a voicemail',
     *   followUp: { title: 'Call again', dueAt: new Date(Date.now() + 2 * 86_400_000) },
     * });
     */
    log(contactId, input, options) {
        return this.send('POST', path `/contacts/${contactId}/activities`, { body: input }, options);
    }
    /** Logs a call. Same as `log(contactId, { type: 'call', body, ...extra })`. */
    logCall(contactId, body, extra = {}, options) {
        return this.log(contactId, { ...extra, type: 'call', body }, options);
    }
    /** Logs an email. */
    logEmail(contactId, body, extra = {}, options) {
        return this.log(contactId, { ...extra, type: 'email', body }, options);
    }
    /** Logs a meeting. */
    logMeeting(contactId, body, extra = {}, options) {
        return this.log(contactId, { ...extra, type: 'meeting', body }, options);
    }
}
/** `zixip.contacts`. */
export class Contacts extends APIResource {
    notes = new ContactNotes(this.core);
    activities = new ContactActivities(this.core);
    emails = new ContactEmails(this.core);
    /**
     * Lists contacts, most recently active first, 50 per page. Await it for the first page or
     * iterate it for every contact.
     * @example
     * for await (const contact of zixip.contacts.list({ stage: 'new', tag: 'vip' })) {
     *   console.log(contact.name, contact.email);
     * }
     */
    list(params = {}, options) {
        return this.paginate(async (cursor) => {
            const res = await this.getJson('/contacts', { ...contactQuery(params), cursor: cursor ?? params.cursor }, options);
            return {
                data: res.contacts,
                nextCursor: res.next,
                hasMore: res.next !== null,
                total: res.total,
                enabled: res.enabled,
                canWrite: res.canWrite,
                canExport: res.canExport,
            };
        });
    }
    /**
     * One contact with its timeline, form answers, tasks, deals and emails.
     * @example const contact = await zixip.contacts.get(contactId);
     */
    async get(contactId, options) {
        const res = await this.getJson(path `/contacts/${contactId}`, undefined, options);
        return res.contact;
    }
    /**
     * Adds a contact by hand (source `manual`). Needs an email or a phone; a person already in the
     * CRM is a `ConflictError` whose `details.contactId` points at them. Resolves to the new id.
     * @example const { id } = await zixip.contacts.create({ name: 'Ana Díaz', email: 'ana@example.com', tags: ['vip'] });
     */
    async create(input, options) {
        const body = { name: '', email: '', phone: '', company: '', tags: [], ...input };
        const res = await this.send('POST', '/contacts', { body }, options);
        return res.contact;
    }
    /**
     * Replaces a contact's fields (all of them: read it first to change a few). The stage has its
     * own method, {@link Contacts.setStage}.
     */
    async update(contactId, fields, options) {
        const res = await this.send('PUT', path `/contacts/${contactId}`, { body: fields }, options);
        return res.contact;
    }
    /** Moves a contact along the pipeline. */
    async setStage(contactId, stage, options) {
        const res = await this.send('PUT', path `/contacts/${contactId}/stage`, { body: { stage } }, options);
        return res.contact;
    }
    /**
     * Newsletter consent for up to 500 contacts. Subscribing needs `attest: true` (they agreed to
     * get your email); contacts who unsubscribed themselves stay unsubscribed (`refused`).
     * @example await zixip.contacts.setMarketing([id], 'subscribed', { attest: true });
     */
    async setMarketing(contactIds, status, params = {}, options) {
        const res = await this.send('POST', '/contacts/marketing', { body: { contactIds, status, ...params } }, options);
        return res.marketing;
    }
    /** Erases a contact (and its tasks and deals). */
    async delete(contactId, options) {
        const res = await this.send('DELETE', path `/contacts/${contactId}`, {}, options);
        return res.contact;
    }
    /**
     * Folds `mergeId` into `keepId`: history, leads and tags move over, the kept contact's own
     * values win. Can't be undone.
     */
    async merge(keepId, mergeId, options) {
        const res = await this.send('POST', '/contacts/merge', { body: { keepId, mergeId } }, options);
        return res.contact;
    }
    /** Contacts that look like the same person (same normalized name), up to 50 groups. */
    async duplicates(options) {
        const res = await this.getJson('/contacts/duplicates', undefined, options);
        return res.groups;
    }
    /** Tags in use with how many contacts carry each, most used first (top 100). */
    async tags(options) {
        const res = await this.getJson('/contacts/tags', undefined, options);
        return res.tags;
    }
    /** How many contacts are at each stage, within the filters. */
    async stages(filter = {}, options) {
        const res = await this.getJson('/contacts/stages', contactQuery(filter), options);
        return res.stages;
    }
    /** How many contacts came from each source, created in `[since, until)` when given. */
    async sources(range = {}, options) {
        const res = await this.getJson('/contacts/sources', { since: toIso(range.since), until: toIso(range.until) }, options);
        return res.sources;
    }
    /**
     * Imports contacts from a CSV (up to 5,000 rows, one transaction). Rows matching an existing
     * email or phone update that contact; rows that can't be used are reported by line.
     * @example
     * const result = await zixip.contacts.import({ csv: 'name,email\nAna,ana@example.com', tags: ['fair-2026'] });
     */
    async import(input, options) {
        const res = await this.send('POST', '/contacts/import', typeof input === 'string'
            ? { rawBody: input, contentType: 'text/csv; charset=utf-8' }
            : { body: input }, options);
        return res.import;
    }
    /**
     * Every contact as CSV text (UTF-8 with a BOM), with the columns asked for (all by default).
     * Needs `lead:export`: a signed-in owner or admin, not an API key.
     */
    exportCsv(params = {}, options) {
        return this.send('GET', '/contacts/export.csv', { query: { fields: params.fields }, responseType: 'text' }, options);
    }
    /**
     * Schedules a follow-up task about this contact (a shortcut for `tasks.create`).
     * @example await zixip.contacts.followUp(contactId, { title: 'Send the quote', dueAt: '2026-12-04T15:00:00Z' });
     */
    async followUp(contactId, input, options) {
        const res = await this.send('POST', '/tasks', { body: { kind: 'follow_up', ...input, contactId } }, options);
        return res.task;
    }
}
/** `zixip.leadEmails`: whether owners and admins get an email for each new lead. */
export class LeadEmails extends APIResource {
    /** The setting, and whether the caller may change it. */
    get(options) {
        return this.getJson('/lead-emails', undefined, options);
    }
    /** Turns new-lead emails on or off (needs `member:manage`: a signed-in owner or admin). */
    async set(on, options) {
        return this.send('PUT', '/lead-emails', { body: { on } }, options);
    }
}
//# sourceMappingURL=contacts.js.map
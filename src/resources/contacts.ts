/**
 * The CRM's contacts: the people behind form answers, card exchanges, imports and manual entries.
 * Needs an API key with `lead:read` to read and `lead:write` (a write key) to change; the CSV
 * export needs `lead:export`, which only signed-in owners and admins have.
 */
import { type RequestOptions, path } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import { type DateInput, type IsoDateTime, toIso } from '../types.ts';
import type { Deal } from './deals.ts';
import { ContactEmails, type EmailView } from './mail.ts';
import type { FollowUpInput, Task, TaskKind, TaskPriority } from './tasks.ts';

/** The stages every workspace starts with. */
export type BuiltInContactStage = 'new' | 'contacted' | 'qualified' | 'won' | 'lost';
/** A stage key: a built-in one, or one the workspace added (`zixip.contacts.stages`). */
export type ContactStage = BuiltInContactStage | (string & {});
/** Newsletter consent: only `subscribed` contacts get newsletters; null = never asked. */
export type MarketingStatus = 'subscribed' | 'unsubscribed';
export type ContactSource = 'form' | 'exchange' | 'manual' | 'import' | 'order' | 'booking';
export type ContactSort = 'activity' | 'created' | 'name';
export type ContactEventKind =
  | 'created'
  | 'form_submitted'
  | 'exchanged'
  | 'note'
  | 'updated'
  | 'activity'
  | 'task'
  | 'deal'
  | 'email'
  | 'order'
  /** An appointment, booked or changed: { action, bookingId, number, service, startsAt, status?, from?, by? }. */
  | 'booking';
export type ActivityType = 'call' | 'email' | 'meeting' | 'message' | 'visit';

/** A contact as lists show it. */
export interface Contact {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string;
  /** '' when unknown, like every profile text field. */
  jobTitle: string;
  city: string;
  /** ISO 3166-1 alpha-2 (`CO`), or ''. */
  country: string;
  tags: string[];
  source: ContactSource;
  stage: ContactStage;
  /** Newsletter consent (null: never asked, so never sent newsletters). */
  marketingStatus: MarketingStatus | null;
  lastActivityAt: IsoDateTime;
  createdAt: IsoDateTime;
  /** The soonest open follow-up's due date; null when nothing is scheduled. */
  nextFollowUpAt: IsoDateTime | null;
  /** Open follow-ups and to-dos about this contact. */
  openTasks: number;
}

/** One entry of a contact's timeline, newest first. */
export interface ContactEvent {
  id: string;
  kind: ContactEventKind;
  /**
   * What happened. `note`: `{ body }`; `activity`: `{ type, body, outcome?, at }`; `task`:
   * `{ action, taskId, title, dueAt? }`; `deal`:
   * `{ action, dealId, title, stage?, from?, ... }`;
   * `updated`: `{ fields }`; `email`: `{ emailId, direction, subject, snippet? }` when one is
   * sent or a reply arrives (`from` when someone other than the contact replied), or
   * `{ emailId, direction, action, subject }` when it bounced or was marked as spam (`action`:
   * `bounced` or `complained`). What a visitor sent (`form_submitted`, `exchanged`, `booking`,
   * `order`) also has `submittedName`, the name they gave, when it isn't the contact's.
   */
  data: Record<string, unknown>;
  /** The teammate who did it (name or email); null for visitors and jobs. */
  by: string | null;
  /** A note or activity the caller may edit or delete. */
  canEdit: boolean;
  createdAt: IsoDateTime;
}

/** A form submission or card exchange kept exactly as sent. */
export interface Lead {
  id: string;
  pageId: string;
  pageTitle: string;
  formBlockId: string;
  answers: { id: string; label: string; kind: string; value: string }[];
  consentTextVersion: string;
  createdAt: IsoDateTime;
}

/** Social networks a contact's profile keeps. */
export type SocialNetwork =
  | 'instagram'
  | 'linkedin'
  | 'facebook'
  | 'x'
  | 'tiktok'
  | 'youtube'
  | 'telegram';

/**
 * Everything a contact holds besides name, email, phone, company and tags. Text fields are ''
 * when unknown.
 */
export interface ContactProfile {
  /** Up to 120 characters. */
  jobTitle: string;
  /** An https address ('' for none); `example.com` is accepted and stored as `https://example.com/`. */
  website: string;
  /** Street and number, up to 200 characters. */
  addressLine: string;
  city: string;
  /** State, province or department. */
  region: string;
  postalCode: string;
  /** ISO 3166-1 alpha-2 (`CO`). A country's name in English or Spanish is accepted on input. */
  country: string;
  /** YYYY-MM-DD, or null. */
  birthday: string | null;
  /** BCP 47 (`es`, `pt-BR`): the language to write to them in. */
  language: string;
  /** Network → handle or address, up to 200 characters each. */
  socials: Partial<Record<SocialNetwork, string>>;
  /** What the team should know at a glance, up to 2,000 characters. */
  about: string;
  /** Your own fields, label → value: up to 30, labels up to 40 characters, values up to 500. */
  custom: Record<string, string>;
}

/** A contact with its profile, timeline, leads, tasks, deals and emails. */
export interface ContactDetail extends Contact, ContactProfile {
  consentedAt: IsoDateTime | null;
  events: ContactEvent[];
  leads: Lead[];
  /** Open tasks (soonest first), then the last 20 done. */
  tasks: Task[];
  /** Open deals first, then won and lost. */
  deals: Deal[];
  /** Emails to and from the contact, newest first (up to 100). */
  /** Empty on a private site (`Zixip.forSite()`): one-to-one email stays in the dashboard. */
  emails: EmailView[];
}

/** The filters shared by `list` and `stages`. */
export interface ContactFilter {
  /** Matches name, email, phone or company. */
  q?: string;
  /** Has this tag. */
  tag?: string;
  /** Doesn't have this tag. */
  tagNot?: string;
  source?: ContactSource;
  sourceNot?: ContactSource;
  /** Newsletter consent: `subscribed`, `unsubscribed`, or `unknown` (never asked). */
  marketing?: MarketingStatus | 'unknown';
  /** Only contacts with a saved email. This does not imply marketing consent. */
  hasEmail?: boolean;
  /** Created at or after. */
  from?: DateInput;
  /** Created before (exclusive). */
  to?: DateInput;
}

export interface ContactListParams extends ContactFilter {
  stage?: ContactStage;
  /** `activity` (default, most recent first), `created` (newest first) or `name` (A–Z). */
  sort?: ContactSort;
  /** Flips the sort's natural direction. */
  dir?: 'asc' | 'desc';
  /** Start after this cursor (a previous page's `nextCursor`). */
  cursor?: string;
}

/** A page of contacts (50 per page). */
export interface ContactPage extends Page<Contact> {
  /** Contacts matching the filters, across all pages. */
  total: number;
  /** The plan collects contacts (the list stays readable when it doesn't). */
  enabled: boolean;
  canWrite: boolean;
  canExport: boolean;
}

/**
 * What you can set on a contact. `update` replaces name, email, phone, company and tags; a
 * profile field left out keeps its value ('' clears it, null clears the birthday).
 */
export interface ContactFields extends Partial<ContactProfile> {
  /** Up to 120 characters. */
  name: string;
  /** '' for none. An email or a phone is required. */
  email: string;
  /** '' for none; digits, spaces, `+()-`. */
  phone: string;
  company: string;
  /** Up to 20 tags of up to 40 characters; stored lowercase. */
  tags: string[];
}

export interface ContactCreateInput extends Partial<ContactFields> {
  stage?: ContactStage;
}

export interface ContactUpdateResult {
  id: string;
  /** The fields that actually changed. */
  changed: (keyof ContactFields)[];
}

export interface ContactImportInput {
  /**
   * The CSV text (up to 5,000 rows). Headers name the columns: name, email, phone, company, tags,
   * stage, and the profile (job_title, website, address, city, region, postal_code, country,
   * birthday, language, about, and one column per social network).
   */
  csv: string;
  /** Tags added to every imported row. */
  tags?: string[];
  /** What each column is, by position (null skips it); overrides the header names. */
  columns?: (ContactImportColumn | null)[];
  /**
   * Subscribe everyone in the file to newsletters. Needs `attest: true`: your word that they
   * agreed to get your email. People who unsubscribed themselves stay unsubscribed.
   */
  subscribe?: boolean;
  attest?: boolean;
}
/** The profile's columns in import and export files. */
export type ContactProfileColumn =
  | 'job_title'
  | 'website'
  | 'address'
  | 'city'
  | 'region'
  | 'postal_code'
  | 'country'
  | 'birthday'
  | 'language';

export type ContactImportColumn =
  | 'name'
  | 'first'
  | 'last'
  | 'email'
  | 'phone'
  | 'company'
  | 'tags'
  | 'stage'
  | ContactProfileColumn
  | 'about'
  | 'instagram'
  | 'linkedin'
  | 'facebook'
  | 'x'
  | 'tiktok'
  | 'youtube'
  | 'telegram';

export interface ContactImportResult {
  rows: number;
  created: number;
  updated: number;
  skipped: number;
  /** The first 200 skipped rows and why. */
  errors: {
    line: number;
    error: 'reachable' | 'email' | 'phone' | 'stage' | 'too_long' | 'limit';
  }[];
  /**
   * Values that weren't kept (the row was): the first 200, by line and column. `newsletter`: with
   * `subscribe`, the row matched a contact by phone that isn't clearly the same person (another email or name, or no name), so nobody was
   * subscribed.
   */
  dropped: { line: number; column: string }[];
}

export type ContactExportField =
  | 'name'
  | 'email'
  | 'phone'
  | 'company'
  | ContactProfileColumn
  | 'instagram'
  | 'linkedin'
  | 'facebook'
  | 'x'
  | 'tiktok'
  | 'youtube'
  | 'telegram'
  | 'about'
  | 'custom'
  | 'tags'
  | 'source'
  | 'stage'
  | 'consented_at'
  | 'created_at'
  | 'last_activity_at'
  /** Newsletter consent: `subscribed`, `unsubscribed` or '' (never asked). */
  | 'newsletter';

export interface DuplicateGroup {
  reason: 'name';
  /** The normalized name they share. */
  key: string;
  contacts: Contact[];
}

export interface ContactFollowUpInput {
  title: string;
  dueAt?: DateInput | null;
  allDay?: boolean;
  remindAt?: DateInput | null;
  kind?: TaskKind;
  priority?: TaskPriority;
  notes?: string;
  /** A teammate's user id; null for nobody. Omitted: the caller (nobody for an API key). */
  assigneeId?: string | null;
  dealId?: string | null;
}

export interface ActivityInput {
  type: ActivityType;
  /** What happened (up to 4,000 characters). */
  body: string;
  /** A short result: "Left a voicemail" (up to 120). */
  outcome?: string;
  /** When it happened; now by default (at most a day ahead). */
  at?: DateInput;
  dealId?: string | null;
  /** An open task this touch finishes. */
  completeTaskId?: string;
  /** The next follow-up, scheduled in the same step. */
  followUp?: FollowUpInput;
}

export interface ActivityResult {
  activity: {
    /** The timeline entry's id: edit or delete it with `contacts.notes.edit/delete`. */
    id: string;
    contactId: string;
    completedTaskId: string | null;
    followUpId: string | null;
  };
  /** The contact as it is now (timeline, tasks and deals included). */
  contact: ContactDetail;
}

function contactQuery(filter: ContactFilter) {
  return { ...filter, from: toIso(filter.from), to: toIso(filter.to) };
}

/** `zixip.contacts.notes`: notes (and logged activities) on a contact's timeline. */
export class ContactNotes extends APIResource {
  /**
   * Adds a note to a contact's timeline. Resolves to the contact's id.
   * @example await zixip.contacts.notes.add(contactId, 'Wants a quote for 200 cards');
   */
  async add(contactId: string, body: string, options?: RequestOptions): Promise<{ id: string }> {
    const res = await this.send<{ contact: { id: string } }>(
      'POST',
      path`/contacts/${contactId}/notes`,
      { body: { body } },
      options,
    );
    return res.contact;
  }

  /** Rewrites a note or logged activity (its author, or anyone with `member:manage`). */
  async edit(
    contactId: string,
    noteId: string,
    body: string,
    options?: RequestOptions,
  ): Promise<{ id: string }> {
    const res = await this.send<{ note: { id: string } }>(
      'PUT',
      path`/contacts/${contactId}/notes/${noteId}`,
      { body: { body } },
      options,
    );
    return res.note;
  }

  /** Deletes a note or logged activity. */
  async delete(
    contactId: string,
    noteId: string,
    options?: RequestOptions,
  ): Promise<{ id: string; deleted: true }> {
    const res = await this.send<{ note: { id: string; deleted: true } }>(
      'DELETE',
      path`/contacts/${contactId}/notes/${noteId}`,
      {},
      options,
    );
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
  log(contactId: string, input: ActivityInput, options?: RequestOptions): Promise<ActivityResult> {
    return this.send<ActivityResult>(
      'POST',
      path`/contacts/${contactId}/activities`,
      { body: input },
      options,
    );
  }

  /** Logs a call. Same as `log(contactId, { type: 'call', body, ...extra })`. */
  logCall(
    contactId: string,
    body: string,
    extra: Omit<ActivityInput, 'type' | 'body'> = {},
    options?: RequestOptions,
  ): Promise<ActivityResult> {
    return this.log(contactId, { ...extra, type: 'call', body }, options);
  }

  /** Logs an email. */
  logEmail(
    contactId: string,
    body: string,
    extra: Omit<ActivityInput, 'type' | 'body'> = {},
    options?: RequestOptions,
  ): Promise<ActivityResult> {
    return this.log(contactId, { ...extra, type: 'email', body }, options);
  }

  /** Logs a meeting. */
  logMeeting(
    contactId: string,
    body: string,
    extra: Omit<ActivityInput, 'type' | 'body'> = {},
    options?: RequestOptions,
  ): Promise<ActivityResult> {
    return this.log(contactId, { ...extra, type: 'meeting', body }, options);
  }
}

/** `zixip.contacts`. */
export class Contacts extends APIResource {
  readonly notes = new ContactNotes(this.core);
  readonly activities = new ContactActivities(this.core);
  readonly emails = new ContactEmails(this.core);

  /**
   * Lists contacts, most recently active first, 50 per page. Await it for the first page or
   * iterate it for every contact.
   * @example
   * for await (const contact of zixip.contacts.list({ stage: 'new', tag: 'vip' })) {
   *   console.log(contact.name, contact.email);
   * }
   */
  list(
    params: ContactListParams = {},
    options?: RequestOptions,
  ): PagePromise<Contact, ContactPage> {
    return this.paginate<Contact, ContactPage>(async (cursor) => {
      const res = await this.getJson<{
        contacts: Contact[];
        next: string | null;
        total: number;
        enabled: boolean;
        canWrite: boolean;
        canExport: boolean;
      }>('/contacts', { ...contactQuery(params), cursor: cursor ?? params.cursor }, options);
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
  async get(contactId: string, options?: RequestOptions): Promise<ContactDetail> {
    const res = await this.getJson<{ contact: ContactDetail }>(
      path`/contacts/${contactId}`,
      undefined,
      options,
    );
    return res.contact;
  }

  /**
   * Adds a contact by hand (source `manual`). Needs an email or a phone; a person already in the
   * CRM is a `ConflictError` whose `details.contactId` points at them. Resolves to the new id.
   * @example const { id } = await zixip.contacts.create({ name: 'Ana Díaz', email: 'ana@example.com', tags: ['vip'] });
   */
  async create(input: ContactCreateInput, options?: RequestOptions): Promise<{ id: string }> {
    const body = { name: '', email: '', phone: '', company: '', tags: [], ...input };
    const res = await this.send<{ contact: { id: string } }>(
      'POST',
      '/contacts',
      { body },
      options,
    );
    return res.contact;
  }

  /**
   * Replaces a contact's fields (all of them: read it first to change a few). The stage has its
   * own method, {@link Contacts.setStage}.
   */
  async update(
    contactId: string,
    fields: ContactFields,
    options?: RequestOptions,
  ): Promise<ContactUpdateResult> {
    const res = await this.send<{ contact: ContactUpdateResult }>(
      'PUT',
      path`/contacts/${contactId}`,
      { body: fields },
      options,
    );
    return res.contact;
  }

  /** Moves a contact along the pipeline. */
  async setStage(
    contactId: string,
    stage: ContactStage,
    options?: RequestOptions,
  ): Promise<{ id: string; stage: ContactStage; changed: boolean }> {
    const res = await this.send<{ contact: { id: string; stage: ContactStage; changed: boolean } }>(
      'PUT',
      path`/contacts/${contactId}/stage`,
      { body: { stage } },
      options,
    );
    return res.contact;
  }

  /**
   * Newsletter consent for up to 500 contacts. Subscribing needs `attest: true` (they agreed to
   * get your email); contacts who unsubscribed themselves stay unsubscribed (`refused`).
   * @example await zixip.contacts.setMarketing([id], 'subscribed', { attest: true });
   */
  async setMarketing(
    contactIds: string[],
    status: MarketingStatus,
    params: { attest?: boolean } = {},
    options?: RequestOptions,
  ): Promise<{ status: MarketingStatus; changed: number; refused: number; missing: number }> {
    const res = await this.send<{
      marketing: { status: MarketingStatus; changed: number; refused: number; missing: number };
    }>('POST', '/contacts/marketing', { body: { contactIds, status, ...params } }, options);
    return res.marketing;
  }

  /** Erases a contact (and its tasks and deals). */
  async delete(
    contactId: string,
    options?: RequestOptions,
  ): Promise<{ id: string; deleted: true }> {
    const res = await this.send<{ contact: { id: string; deleted: true } }>(
      'DELETE',
      path`/contacts/${contactId}`,
      {},
      options,
    );
    return res.contact;
  }

  /**
   * Folds `mergeId` into `keepId`: history, leads and tags move over, the kept contact's own
   * values win. Can't be undone.
   */
  async merge(
    keepId: string,
    mergeId: string,
    options?: RequestOptions,
  ): Promise<{ id: string; merged: string; changed: string[] }> {
    const res = await this.send<{ contact: { id: string; merged: string; changed: string[] } }>(
      'POST',
      '/contacts/merge',
      { body: { keepId, mergeId } },
      options,
    );
    return res.contact;
  }

  /** Contacts that look like the same person (same normalized name), up to 50 groups. */
  async duplicates(options?: RequestOptions): Promise<DuplicateGroup[]> {
    const res = await this.getJson<{ groups: DuplicateGroup[] }>(
      '/contacts/duplicates',
      undefined,
      options,
    );
    return res.groups;
  }

  /** Tags in use with how many contacts carry each, most used first (top 100). */
  async tags(options?: RequestOptions): Promise<{ tag: string; count: number }[]> {
    const res = await this.getJson<{ tags: { tag: string; count: number }[] }>(
      '/contacts/tags',
      undefined,
      options,
    );
    return res.tags;
  }

  /** How many contacts are at each stage, within the filters. */
  async stages(
    filter: ContactFilter = {},
    options?: RequestOptions,
  ): Promise<Record<ContactStage, number>> {
    const res = await this.getJson<{ stages: Record<ContactStage, number> }>(
      '/contacts/stages',
      contactQuery(filter),
      options,
    );
    return res.stages;
  }

  /** How many contacts came from each source, created in `[since, until)` when given. */
  async sources(
    range: { since?: DateInput; until?: DateInput } = {},
    options?: RequestOptions,
  ): Promise<Record<ContactSource, number>> {
    const res = await this.getJson<{ sources: Record<ContactSource, number> }>(
      '/contacts/sources',
      { since: toIso(range.since), until: toIso(range.until) },
      options,
    );
    return res.sources;
  }

  /**
   * Imports contacts from a CSV (up to 5,000 rows, one transaction). Rows matching an existing
   * email or phone update that contact; rows that can't be used are reported by line.
   * @example
   * const result = await zixip.contacts.import({ csv: 'name,email\nAna,ana@example.com', tags: ['fair-2026'] });
   */
  async import(
    input: string | ContactImportInput,
    options?: RequestOptions,
  ): Promise<ContactImportResult> {
    const res = await this.send<{ import: ContactImportResult }>(
      'POST',
      '/contacts/import',
      typeof input === 'string'
        ? { rawBody: input, contentType: 'text/csv; charset=utf-8' }
        : { body: input },
      options,
    );
    return res.import;
  }

  /**
   * Every contact as CSV text (UTF-8 with a BOM), with the columns asked for (all by default).
   * Needs `lead:export`: a signed-in owner or admin, not an API key.
   */
  exportCsv(
    params: { fields?: ContactExportField[] } = {},
    options?: RequestOptions,
  ): Promise<string> {
    return this.send<string>(
      'GET',
      '/contacts/export.csv',
      { query: { fields: params.fields }, responseType: 'text' },
      options,
    );
  }

  /**
   * Schedules a follow-up task about this contact (a shortcut for `tasks.create`).
   * @example await zixip.contacts.followUp(contactId, { title: 'Send the quote', dueAt: '2026-12-04T15:00:00Z' });
   */
  async followUp(
    contactId: string,
    input: ContactFollowUpInput,
    options?: RequestOptions,
  ): Promise<Task> {
    const res = await this.send<{ task: Task }>(
      'POST',
      '/tasks',
      { body: { kind: 'follow_up', ...input, contactId } },
      options,
    );
    return res.task;
  }
}

/** `zixip.leadEmails`: whether owners and admins get an email for each new lead. */
export class LeadEmails extends APIResource {
  /** The setting, and whether the caller may change it. */
  get(options?: RequestOptions): Promise<{ on: boolean; canManage: boolean }> {
    return this.getJson('/lead-emails', undefined, options);
  }

  /** Turns new-lead emails on or off (needs `member:manage`: a signed-in owner or admin). */
  async set(on: boolean, options?: RequestOptions): Promise<{ on: boolean }> {
    return this.send<{ on: boolean }>('PUT', '/lead-emails', { body: { on } }, options);
  }
}

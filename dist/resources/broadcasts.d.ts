/**
 * Newsletters (`zixip.broadcasts`): one email sent to every subscribed contact in an audience
 * (tags, stages, sources). Write a draft, check its audience, send a test to yourself, then send it
 * now or at a time. Needs `mail:broadcast` to write and send (Owners and Admins, and write keys);
 * `lead:read` to read. Only contacts with `marketingStatus: 'subscribed'` get newsletters.
 *
 * The body is plain text with a small safe subset: `# ` headings, `- ` bullets, `**bold**`,
 * `[text](https://…)` links (alone on a line: a button) and `{{first_name}}`.
 */
import { type RequestOptions } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import { type DateInput, type IsoDateTime } from '../types.ts';
import type { ContactSource, ContactStage } from './contacts.ts';
export type BroadcastStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'cancelled' | 'stopped';
/** Who gets it: any of the tags, AND any of the stages, AND any of the sources (empty = all). */
export interface BroadcastAudience {
    tags: string[];
    stages: ContactStage[];
    sources: ContactSource[];
}
export interface BroadcastStats {
    /** Everyone it was written to so far. */
    recipients: number;
    /** Waiting for their turn. */
    queued: number;
    /** Handed to the mail service. */
    sent: number;
    delivered: number;
    bounced: number;
    complained: number;
    failed: number;
    unsubscribed: number;
    replies: number;
}
export interface Broadcast {
    id: string;
    subject: string;
    /** The line inboxes show after the subject. */
    preheader: string;
    body: string;
    /** Your verified domain's address; null sends from the workspace's shared address. */
    fromEmail: string | null;
    /** '' uses the workspace's name. */
    fromName: string;
    audience: BroadcastAudience;
    status: BroadcastStatus;
    scheduledAt: IsoDateTime | null;
    startedAt: IsoDateTime | null;
    finishedAt: IsoDateTime | null;
    /** Why it ended early: `limit` (the month's newsletter emails), `ramp`, `paused`, `team`… */
    stopReason: string | null;
    createdAt: IsoDateTime;
    updatedAt: IsoDateTime;
    stats: BroadcastStats;
}
/** A newsletter with its link clicks (only links that are the workspace's own short links). */
export interface BroadcastDetail extends Broadcast {
    links: {
        url: string;
        linkId: string | null;
        clicks: number | null;
    }[];
}
export interface BroadcastInput {
    subject?: string;
    preheader?: string;
    body?: string;
    fromEmail?: string | null;
    fromName?: string;
    audience?: Partial<BroadcastAudience>;
}
export interface BroadcastSetup {
    /** Newsletter emails a month on the plan (0: newsletters start on Starter). */
    monthlyMax: number;
    sentThisMonth: number;
    /** The shared sender (`{handle}@mail.zixip.com`) and how many one newsletter from it may reach. */
    sharedSender: string;
    sharedSenderMax: number;
    verifiedDomains: string[];
    postalAddress: string;
    accent: string;
    workspace: string;
    /** The new-account email limit applies (20 a day) and imported contacts are left out. */
    newAccount: boolean;
    enabled: boolean;
    canSend: boolean;
    canManage: boolean;
}
/** A page of newsletters, newest first (25 per page). */
export type BroadcastPage = Page<Broadcast>;
/** `zixip.broadcasts`. */
export declare class Broadcasts extends APIResource {
    /** Newsletters, newest first. Await for the first page or iterate for all. */
    list(options?: RequestOptions): PagePromise<Broadcast, BroadcastPage>;
    get(broadcastId: string, options?: RequestOptions): Promise<BroadcastDetail>;
    /**
     * Starts a draft.
     * @example
     * const draft = await zixip.broadcasts.create({
     *   subject: 'December news', body: 'Hi {{first_name}},\n\nWe open late on Fridays now.',
     *   audience: { tags: ['regulars'] },
     * });
     */
    create(input?: BroadcastInput, options?: RequestOptions): Promise<BroadcastDetail>;
    /** Changes a draft (scheduled ones: `cancel` first). */
    update(broadcastId: string, input: BroadcastInput, options?: RequestOptions): Promise<BroadcastDetail>;
    delete(broadcastId: string, options?: RequestOptions): Promise<{
        id: string;
        deleted: true;
    }>;
    /** How many subscribed contacts an audience reaches now. */
    audience(audience: Partial<BroadcastAudience>, options?: RequestOptions): Promise<{
        count: number;
        importedLeftOut: number;
    }>;
    /**
     * Sends it now, or at `at` (up to 60 days ahead). Refused when the audience is bigger than
     * what's left of the month's newsletter emails.
     * @example await zixip.broadcasts.start(draft.id, { at: '2026-12-15T14:00:00Z' });
     */
    start(broadcastId: string, params?: {
        at?: DateInput;
    }, options?: RequestOptions): Promise<BroadcastDetail>;
    /** Scheduled: back to a draft. Sending: stops (the rest is never sent). */
    cancel(broadcastId: string, options?: RequestOptions): Promise<BroadcastDetail>;
    /** A test copy to the signed-in person (not available to API keys; 10 a day). */
    test(broadcastId: string, options?: RequestOptions): Promise<{
        id: string;
        to: string;
    }>;
    /** Limits, usage, senders and settings. */
    setup(options?: RequestOptions): Promise<BroadcastSetup>;
    /** The postal address every newsletter carries (required) and its accent color (`#rrggbb`). */
    updateSettings(settings: {
        postalAddress?: string;
        accent?: string;
    }, options?: RequestOptions): Promise<{
        postalAddress: string;
        accent: string;
    }>;
}

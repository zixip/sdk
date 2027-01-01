/**
 * The shared inbox (`zixip.inbox`): every inbound conversation in one list (form messages, email
 * replies, customers' bookings and changes), assigned to a teammate and marked done or open. A new
 * message reopens a done conversation. `lead:read` to read, `lead:write` to change.
 */
import type { RequestOptions } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';

export type InboxKind = 'form' | 'email' | 'booking';
export type InboxStatus = 'open' | 'done';

export interface InboxThread {
  id: string;
  kind: InboxKind;
  /** The lead (`zixip.leads`), the thread's first email, or the booking (`zixip.bookings`). */
  threadKey: string;
  status: InboxStatus;
  subject: string;
  preview: string;
  messages: number;
  contact: { id: string; name: string; email: string | null; phone: string | null } | null;
  /**
   * The name given with the message when the contact goes by another one (people sharing a phone
   * are one contact) or there is no contact. Null when it's the contact's own name.
   */
  submittedName: string | null;
  assignee: { id: string; name: string | null; email: string } | null;
  lastMessageAt: IsoDateTime;
  doneAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

export interface InboxListParams {
  /** `open` (default) or `done`. */
  status?: InboxStatus;
  /** `me`, `unassigned`, or a teammate's user id. */
  assignee?: 'me' | 'unassigned' | (string & {});
  kind?: InboxKind;
  cursor?: string;
}

export interface InboxPage extends Page<InboxThread> {
  counts: { open: number; mine: number; unassigned: number; done: number };
  canWrite: boolean;
}

/** `zixip.inbox`. */
export class Inbox extends APIResource {
  /** Newest activity first, 50 per page. */
  list(
    params: InboxListParams = {},
    options?: RequestOptions,
  ): PagePromise<InboxThread, InboxPage> {
    return this.paginate<InboxThread, InboxPage>(async (cursor) => {
      const res = await this.getJson<{
        threads: InboxThread[];
        next: string | null;
        counts: InboxPage['counts'];
        canWrite: boolean;
      }>('/inbox', { ...params, cursor: cursor ?? params.cursor }, options);
      return {
        data: res.threads,
        nextCursor: res.next,
        hasMore: res.next !== null,
        counts: res.counts,
        canWrite: res.canWrite,
      };
    });
  }

  /** Assigns conversations to a teammate who can see contacts (null unassigns). */
  async assign(
    threadIds: string[],
    assigneeUserId: string | null,
    options?: RequestOptions,
  ): Promise<{ updated: number; assigneeUserId: string | null }> {
    const res = await this.send<{ inbox: { updated: number; assigneeUserId: string | null } }>(
      'POST',
      '/inbox/assign',
      { body: { threadIds, assigneeUserId } },
      options,
    );
    return res.inbox;
  }

  /** Marks conversations done, or open again. */
  async setStatus(
    threadIds: string[],
    status: InboxStatus,
    options?: RequestOptions,
  ): Promise<{ updated: number; status: InboxStatus }> {
    const res = await this.send<{ inbox: { updated: number; status: InboxStatus } }>(
      'POST',
      '/inbox/status',
      { body: { threadIds, status } },
      options,
    );
    return res.inbox;
  }
}

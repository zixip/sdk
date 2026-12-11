/**
 * CRM tasks and follow-ups: what the team has to do next, about a contact or a deal. Reading
 * needs `lead:read`; changing needs `lead:write` (a write key). Every write resolves to the task
 * as it is now.
 */
import { type RequestOptions } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import type { ContactRef, DateInput, IsoDateTime, Person } from '../types.ts';
import type { DealStage } from './deals.ts';
export type TaskKind = 'follow_up' | 'call' | 'email' | 'meeting' | 'todo';
export type TaskPriority = 'low' | 'normal' | 'high';
export type TaskStatus = 'open' | 'done';
/** Which tasks a list shows. `open` (the default) is everything still to do. */
export type TaskListView = 'open' | 'overdue' | 'today' | 'upcoming' | 'unscheduled' | 'done' | 'all';
export interface Task {
    id: string;
    kind: TaskKind;
    title: string;
    notes: string;
    priority: TaskPriority;
    status: TaskStatus;
    dueAt: IsoDateTime | null;
    /** Due on that day rather than at that time. */
    allDay: boolean;
    remindAt: IsoDateTime | null;
    /** Open and past due (an all-day task: once its day is over). */
    overdue: boolean;
    assignee: Person | null;
    contact: ContactRef | null;
    deal: {
        id: string;
        title: string;
        stage: DealStage;
    } | null;
    completedAt: IsoDateTime | null;
    completedBy: Person | null;
    createdAt: IsoDateTime;
    updatedAt: IsoDateTime;
}
export interface TaskListParams {
    view?: TaskListView;
    contactId?: string;
    dealId?: string;
    /** `me` (the signed-in person; matches nothing for an API key), `none`, or a user id. */
    assignee?: string;
    /** Matches the title, the contact's name or company. */
    q?: string;
    /** IANA time zone for `today` and `upcoming`; the workspace's zone by default. */
    tz?: string;
    /** Page size, 1–200 (default 50). */
    limit?: number;
    /** A previous page's `nextCursor`. */
    cursor?: string;
}
export interface TaskPage extends Page<Task> {
    view: TaskListView;
    canWrite: boolean;
}
export interface TaskCounts {
    open: number;
    overdue: number;
    today: number;
    upcoming: number;
    unscheduled: number;
    /** Done in the last 7 days. */
    doneThisWeek: number;
}
export interface TaskCreateInput {
    /** Up to 200 characters. */
    title: string;
    notes?: string;
    /** Default `follow_up`. */
    kind?: TaskKind;
    /** Default `normal`. */
    priority?: TaskPriority;
    /** When it's due; null (default) for "someday". */
    dueAt?: DateInput | null;
    allDay?: boolean;
    /** When to email the assignee a reminder. */
    remindAt?: DateInput | null;
    /** A teammate's user id; null for nobody. Omitted: the caller (nobody for an API key). */
    assigneeId?: string | null;
    contactId?: string | null;
    /** A deal brings its contact along. */
    dealId?: string | null;
}
/** Fields left out stay as they are; `null` clears the ones that can be empty. */
export type TaskUpdateInput = Partial<{
    title: string;
    notes: string;
    kind: TaskKind;
    priority: TaskPriority;
    dueAt: DateInput | null;
    allDay: boolean;
    remindAt: DateInput | null;
    assigneeId: string | null;
    contactId: string | null;
    dealId: string | null;
}>;
/** The next follow-up, scheduled in the same step as finishing a task or logging an activity. */
export interface FollowUpInput {
    title: string;
    dueAt?: DateInput | null;
    allDay?: boolean;
    remindAt?: DateInput | null;
    kind?: TaskKind;
    assigneeId?: string | null;
}
export interface TaskCompleteInput {
    /** What came of it; kept on the contact's timeline (up to 2,000 characters). */
    outcome?: string;
    /** The next follow-up (same contact, deal and assignee). */
    followUp?: FollowUpInput;
}
export interface TaskCompleteResult {
    task: Task;
    /** The follow-up created in the same step, if one was asked for. */
    followUp: Task | null;
}
/** A teammate who can be assigned tasks and own deals. */
export type CrmMember = Person;
/** `zixip.tasks`. */
export declare class Tasks extends APIResource {
    /**
     * Lists tasks, 50 per page by default. Open views sort soonest due first; `done` latest first.
     * @example
     * for await (const task of zixip.tasks.list({ view: 'overdue' })) console.log(task.title);
     */
    list(params?: TaskListParams, options?: RequestOptions): PagePromise<Task, TaskPage>;
    /** Open tasks per bucket and done in the last 7 days. */
    counts(params?: {
        assignee?: string;
        tz?: string;
    }, options?: RequestOptions): Promise<TaskCounts>;
    /** One task. */
    /**
     * Every task, open and done, as CSV (UTF-8 with a byte-order mark, formula-safe cells).
     * @example await Bun.write('tasks.csv', await zixip.tasks.exportCsv());
     */
    exportCsv(options?: RequestOptions): Promise<string>;
    get(taskId: string, options?: RequestOptions): Promise<Task>;
    /**
     * Creates a task.
     * @example
     * const task = await zixip.tasks.create({ title: 'Send the quote', contactId, dueAt: new Date('2026-12-04T15:00:00Z') });
     */
    create(input: TaskCreateInput, options?: RequestOptions): Promise<Task>;
    /** Changes a task. Moving its due date or reminder re-arms the reminder email. */
    update(taskId: string, input: TaskUpdateInput, options?: RequestOptions): Promise<Task>;
    /**
     * Marks a task done, optionally with an outcome and the next follow-up.
     * @example
     * const { followUp } = await zixip.tasks.complete(taskId, {
     *   outcome: 'Sent the quote',
     *   followUp: { title: 'Ask about the quote', dueAt: '2026-12-09T15:00:00Z' },
     * });
     */
    complete(taskId: string, input?: TaskCompleteInput, options?: RequestOptions): Promise<TaskCompleteResult>;
    /** Opens a done task again. */
    reopen(taskId: string, options?: RequestOptions): Promise<Task>;
    /** Deletes a task. */
    delete(taskId: string, options?: RequestOptions): Promise<{
        id: string;
        deleted: true;
    }>;
}
/** `zixip.crm`: CRM-wide lookups. */
export declare class Crm extends APIResource {
    /** Teammates who can be assigned tasks and own deals, and the caller's user id (null for a key). */
    members(options?: RequestOptions): Promise<{
        members: CrmMember[];
        me: string | null;
    }>;
}

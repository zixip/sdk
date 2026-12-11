/**
 * CRM deals: the sales pipeline (lead → qualified → proposal → negotiation → won / lost). Reading
 * needs `lead:read`; changing needs `lead:write` (a write key). Every write resolves to the deal
 * as it is now. Values are in the currency's major unit (1250.5 = $1,250.50).
 */
import { type RequestOptions, path } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import type { ContactRef, IsoDate, IsoDateTime, Person } from '../types.ts';
import type { Task } from './tasks.ts';

export type DealStage = 'lead' | 'qualified' | 'proposal' | 'negotiation' | 'won' | 'lost';

export interface Deal {
  id: string;
  title: string;
  /** Major units of `currency`. */
  value: number;
  /** ISO 4217 (`USD`, `COP`). */
  currency: string;
  stage: DealStage;
  /** The deal's own chance (0–100), or its stage's default. */
  probability: number;
  /** Whether `probability` was set on the deal (false: the stage's default). */
  probabilitySet: boolean;
  expectedCloseOn: IsoDate | null;
  owner: Person | null;
  contact: ContactRef | null;
  notes: string;
  lostReason: string;
  closedAt: IsoDateTime | null;
  stageChangedAt: IsoDateTime;
  /** Open tasks on this deal, and the soonest due date among them. */
  openTasks: number;
  nextTaskDueAt: IsoDateTime | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface DealListParams {
  /** A stage, `open` (not won or lost), `closed`, or `all` (default). */
  stage?: DealStage | 'open' | 'closed' | 'all';
  contactId?: string;
  /** `me` (the signed-in person), `none`, or a user id. */
  owner?: string;
  q?: string;
  /** Page size, 1–500 (default 100). */
  limit?: number;
  cursor?: string;
}

export interface DealPage extends Page<Deal> {
  canWrite: boolean;
}

export interface PipelineStage {
  stage: DealStage;
  count: number;
  /** Sum per currency, in major units (currencies never add up), raw and weighted by probability. */
  values: { currency: string; value: number; weighted: number }[];
}

export interface Pipeline {
  stages: PipelineStage[];
  /** Deals closed in the last 30 days; `winRate` is null when none closed. */
  last30Days: {
    won: number;
    lost: number;
    winRate: number | null;
    /** What the won deals were worth, per currency (major units). */
    wonValues: { currency: string; value: number }[];
  };
}

export interface DealCreateInput {
  /** Up to 200 characters. */
  title: string;
  /** Major units, two decimals at most (default 0). */
  value?: number;
  /** Default `USD`. */
  currency?: string;
  /** Default `lead`. */
  stage?: DealStage;
  /** 0–100; null uses the stage's default. */
  probability?: number | null;
  /** `YYYY-MM-DD`. */
  expectedCloseOn?: IsoDate | null;
  /** A teammate's user id; null for nobody. Omitted: the caller (nobody for an API key). */
  ownerId?: string | null;
  contactId?: string | null;
  notes?: string;
  lostReason?: string;
}

/** Fields left out stay as they are. A new `stage` moves the deal like `move` does. */
export type DealUpdateInput = Partial<{
  title: string;
  value: number;
  currency: string;
  stage: DealStage;
  probability: number | null;
  expectedCloseOn: IsoDate | null;
  ownerId: string | null;
  contactId: string | null;
  notes: string;
  lostReason: string;
}>;

/** `zixip.deals`. */
export class Deals extends APIResource {
  /**
   * Lists deals, most recently moved first, 100 per page by default.
   * @example const open = await zixip.deals.list({ stage: 'open' }).toArray();
   */
  list(params: DealListParams = {}, options?: RequestOptions): PagePromise<Deal, DealPage> {
    return this.paginate<Deal, DealPage>(async (cursor) => {
      const res = await this.getJson<{
        deals: Deal[];
        nextCursor: string | null;
        canWrite: boolean;
      }>('/deals', { ...params, cursor: cursor ?? params.cursor }, options);
      return {
        data: res.deals,
        nextCursor: res.nextCursor,
        hasMore: res.nextCursor !== null,
        canWrite: res.canWrite,
      };
    });
  }

  /** Per stage: count and value per currency (raw and weighted), plus the last 30 days. */
  pipeline(
    params: { owner?: string; contactId?: string } = {},
    options?: RequestOptions,
  ): Promise<Pipeline> {
    return this.getJson<Pipeline>('/deals/pipeline', params, options);
  }

  /** One deal and its tasks (all of them, up to 200). */
  /**
   * Every deal as CSV (UTF-8 with a byte-order mark, formula-safe cells).
   * @example await Bun.write('deals.csv', await zixip.deals.exportCsv());
   */
  exportCsv(options?: RequestOptions): Promise<string> {
    return this.send<string>('GET', '/deals/export.csv', { responseType: 'text' }, options);
  }

  get(dealId: string, options?: RequestOptions): Promise<{ deal: Deal; tasks: Task[] }> {
    return this.getJson(path`/deals/${dealId}`, undefined, options);
  }

  /**
   * Opens a deal.
   * @example const deal = await zixip.deals.create({ title: '200 NFC cards', value: 1800, currency: 'USD', contactId });
   */
  async create(input: DealCreateInput, options?: RequestOptions): Promise<Deal> {
    const res = await this.send<{ deal: Deal }>('POST', '/deals', { body: input }, options);
    return res.deal;
  }

  /** Changes a deal. */
  async update(dealId: string, input: DealUpdateInput, options?: RequestOptions): Promise<Deal> {
    const res = await this.send<{ deal: Deal }>(
      'PATCH',
      path`/deals/${dealId}`,
      { body: input },
      options,
    );
    return res.deal;
  }

  /**
   * Moves a deal to a stage (the board's drag and drop). Winning it wins the contact.
   * @example await zixip.deals.move(dealId, 'proposal');
   */
  async move(
    dealId: string,
    stage: DealStage,
    extra: { lostReason?: string } = {},
    options?: RequestOptions,
  ): Promise<Deal> {
    const res = await this.send<{ deal: Deal }>(
      'PUT',
      path`/deals/${dealId}/stage`,
      { body: { stage, ...extra } },
      options,
    );
    return res.deal;
  }

  /** Marks a deal won. */
  win(dealId: string, options?: RequestOptions): Promise<Deal> {
    return this.move(dealId, 'won', {}, options);
  }

  /** Marks a deal lost, with why (kept on the deal and the timeline). */
  lose(dealId: string, reason?: string, options?: RequestOptions): Promise<Deal> {
    return this.move(dealId, 'lost', reason === undefined ? {} : { lostReason: reason }, options);
  }

  /** Deletes a deal. */
  async delete(dealId: string, options?: RequestOptions): Promise<{ id: string; deleted: true }> {
    const res = await this.send<{ deal: { id: string; deleted: true } }>(
      'DELETE',
      path`/deals/${dealId}`,
      {},
      options,
    );
    return res.deal;
  }
}

/**
 * An Untura partner's tag inventory (partners.untura.co): batches, their tags, pre-assigning
 * tags to buyers and pointing self-managed tags somewhere. Needs `inventory:read` /
 * `inventory:assign` (partner members); `setDestination` needs `link:publish`.
 */
import { type RequestOptions, path } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime, Target } from '../types.ts';

export type BatchStatus =
  | 'draft'
  | 'generated'
  | 'sent'
  | 'received'
  | 'verified'
  | 'quarantined'
  | 'delivered'
  | 'closed';

export interface InventoryBatch {
  id: string;
  ref: string;
  status: BatchStatus;
  claimMode: 'printed_code' | 'preassignment' | 'batch' | 'self_managed';
  chipType: string;
  quantity: number;
  domain: string;
  bundle: { plan: string; months: number } | null;
  createdAt: IsoDateTime;
  /** Tags by status. */
  counts: { inStock: number; assigned: number; active: number; other: number };
}

/** Where a tag is: in the partner's stock, pre-assigned, claimed and live, or taken out of use. */
export type InventoryTagStatus =
  | 'in_stock'
  | 'assigned'
  | 'active'
  | 'paused'
  | 'blocked'
  | 'retired';

export interface InventoryTag {
  entryPointId: string;
  seq: number;
  serial: string;
  code: string;
  status: InventoryTagStatus;
  /** Still in this org's custody. */
  mine: boolean;
  destination: string | null;
  invitedEmail: string | null;
  claimedAt: IsoDateTime | null;
}

export interface InventoryTagPage extends Page<InventoryTag> {
  /** Tags in the batch. */
  total: number;
  /** This page's number (0-based, 100 tags each). */
  page: number;
}

const TAGS_PAGE = 100;

/** `zixip.inventory`. Untura partner session. */
export class Inventory extends APIResource {
  /** The partner's batches, newest first. */
  async list(options?: RequestOptions): Promise<InventoryBatch[]> {
    const res = await this.getJson<{ batches: InventoryBatch[] }>('/inventory', undefined, options);
    return res.batches;
  }

  /**
   * A batch's tags, 100 per page. `nextCursor` is the next page number as a string.
   * @example const tags = await zixip.inventory.tags(batchId).toArray();
   */
  tags(
    batchId: string,
    params: { page?: number } = {},
    options?: RequestOptions,
  ): PagePromise<InventoryTag, InventoryTagPage> {
    return this.paginate<InventoryTag, InventoryTagPage>(async (cursor) => {
      const page = cursor === undefined ? (params.page ?? 0) : Number(cursor);
      const res = await this.getJson<{ tags: InventoryTag[]; total: number }>(
        path`/inventory/${batchId}`,
        { page },
        options,
      );
      const hasMore = (page + 1) * TAGS_PAGE < res.total;
      return {
        data: res.tags,
        nextCursor: hasMore ? String(page + 1) : null,
        hasMore,
        total: res.total,
        page,
      };
    });
  }

  /** Pre-assigns tags to a buyer and emails them an invitation to claim them. */
  assign(
    input: { entryPointIds: string[]; email: string; phone?: string; destination?: Target },
    options?: RequestOptions,
  ): Promise<{ tags: number; url: string; emailed: boolean }> {
    return this.send('POST', '/inventory/assign', { body: input }, options);
  }

  /** Points self-managed tags at a destination (each tag gets its own link the first time). */
  setDestination(
    input: { entryPointIds: string[]; target: Target },
    options?: RequestOptions,
  ): Promise<{ tags: number }> {
    return this.send('PUT', '/inventory/destination', { body: input }, options);
  }
}

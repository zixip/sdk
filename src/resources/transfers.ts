/**
 * Sending NFC tags to another Zixip workspace by email. Needs `entry_point:transfer` (and
 * `entry_point:claim` to accept): signed-in owners and admins, not API keys.
 */
import { type RequestOptions, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';

export interface OutgoingTransfer {
  id: string;
  email: string;
  /** Printed codes of the tags on their way. */
  codes: string[];
  createdAt: IsoDateTime;
  expiresAt: IsoDateTime;
}

/** `zixip.transfers`. Signed-in session only. */
export class Transfers extends APIResource {
  /** Transfers still waiting to be accepted, oldest first. */
  async list(options?: RequestOptions): Promise<OutgoingTransfer[]> {
    const res = await this.getJson<{ transfers: OutgoingTransfer[] }>(
      '/transfers',
      undefined,
      options,
    );
    return res.transfers;
  }

  /** Sends tags (entry point ids, up to 500) to an email; it gets a link to accept them. */
  create(
    input: { entryPointIds: string[]; email: string },
    options?: RequestOptions,
  ): Promise<{ id: string; tags: number; url: string; emailed: boolean }> {
    return this.send('POST', '/transfers', { body: input }, options);
  }

  /** Takes a pending transfer back. */
  cancel(transferId: string, options?: RequestOptions): Promise<{ cancelled: true }> {
    return this.send('DELETE', path`/transfers/${transferId}`, {}, options);
  }

  /** Brings the tags of a transfer (its token, from the link) into this workspace. */
  accept(
    token: string,
    options?: RequestOptions,
  ): Promise<{ received: number; linkIds: string[] }> {
    return this.send('POST', '/transfers/accept', { body: { token } }, options);
  }
}

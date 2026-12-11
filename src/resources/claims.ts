/**
 * Claiming Untura NFC tags into a Zixip workspace: one tag by its printed code, or the tags a
 * reseller pre-assigned by email. Needs `entry_point:claim` (signed-in owners and admins).
 */
import type { RequestOptions } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';

export type ClaimDeviceResult =
  | { claimed: true; linkIds: string[] }
  | { claimed: false; reason: 'wrong_code' | 'too_many_attempts' }
  | { claimed: false; reason: 'locked'; until: IsoDateTime };

/** `zixip.claims`. Signed-in session only. */
export class Claims extends APIResource {
  /** Claims one tag with the code printed on its card. A wrong code resolves, it doesn't throw. */
  device(
    input: { entryPointId: string; code: string },
    options?: RequestOptions,
  ): Promise<ClaimDeviceResult> {
    return this.send('POST', '/claims/device', { body: input }, options);
  }

  /** Claims the tags of a reseller's invitation (its token). */
  invite(token: string, options?: RequestOptions): Promise<{ claimed: number; linkIds: string[] }> {
    return this.send('POST', '/claims/invite', { body: { token } }, options);
  }
}

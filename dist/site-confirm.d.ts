/**
 * Waiting for a private site's member to confirm a call in Zixip (ADR-0027 §6). Loaded by the
 * member client (site-member.ts) only when the API answers `confirmation_required`.
 */
import type { Pending } from './site-member.ts';
/**
 * Opens the app's confirm page in a new tab (the write came from a click, so a popup is
 * allowed) and fires `zixip:confirm` on `window` with `{ confirmationId, confirmUrl, kind }`
 * either way: a popup blocker leaves no trace (the app sends COOP), so the page can show its own
 * "Open Zixip to confirm" link. Polls `status` until the member answers; throws `fail('declined')`
 * or `fail('expired')`.
 */
export declare function waitForConfirmation(pending: Pending, get: (path: string) => Promise<{
    confirmation: {
        status: string;
    };
}>, fail: (code: 'declined' | 'expired', message: string) => Error): Promise<void>;
/** Accept only the dashboard URL for this exact workspace and request, as issued by confirmUrlOf. */
export declare function confirmationOf(details: unknown, orgId: string, siteBase: string, trustedApi: string): Pending | null;

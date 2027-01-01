/**
 * Waiting for a private site's member to confirm a call in Zixip (ADR-0027 §6). Loaded by the
 * member client (site-member.ts) only when the API answers `confirmation_required`.
 */
import type { Pending } from './site-member.ts';

/** How often a page checks whether its member answered, and for how long (expiry is 10 min). */
const POLL_MS = 2000;
const WAIT_MS = 11 * 60_000;

/**
 * Opens the app's confirm page in a new tab (the write came from a click, so a popup is
 * allowed) and fires `zixip:confirm` on `window` with `{ confirmationId, confirmUrl, kind }`
 * either way: a popup blocker leaves no trace (the app sends COOP), so the page can show its own
 * "Open Zixip to confirm" link. Polls `status` until the member answers; throws `fail('declined')`
 * or `fail('expired')`.
 */
export async function waitForConfirmation(
  pending: Pending,
  get: (path: string) => Promise<{ confirmation: { status: string } }>,
  fail: (code: 'declined' | 'expired', message: string) => Error,
): Promise<void> {
  const g = globalThis as {
    dispatchEvent?: (event: Event) => boolean;
    open?: (url: string, target: string, features: string) => unknown;
  };
  try {
    g.dispatchEvent?.(new CustomEvent('zixip:confirm', { detail: { ...pending } }));
    g.open?.(pending.confirmUrl, '_blank', 'noopener');
  } catch {
    // No window (tests, workers): polling still works.
  }
  const path = `/site-confirmations/${encodeURIComponent(pending.confirmationId)}/status`;
  const until = Date.now() + WAIT_MS;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    const { status } = (await get(path)).confirmation;
    if (status === 'approved') return;
    if (status === 'declined') throw fail('declined', 'You didn’t allow this in Zixip');
    if (status !== 'pending') break;
  }
  throw fail('expired', 'The confirmation in Zixip expired: try again');
}

/** Accept only the dashboard URL for this exact workspace and request, as issued by confirmUrlOf. */
export function confirmationOf(
  details: unknown,
  orgId: string,
  siteBase: string,
  trustedApi: string,
): Pending | null {
  if (
    !orgId ||
    !details ||
    typeof details !== 'object' ||
    !('confirmationId' in details) ||
    typeof details.confirmationId !== 'string' ||
    !('confirmUrl' in details) ||
    !('kind' in details) ||
    typeof details.kind !== 'string'
  )
    return null;
  const { confirmationId, confirmUrl, kind } = details;
  const site = new URL(siteBase);
  const local =
    site.protocol === 'http:' &&
    (site.hostname === 'localhost' || site.hostname.endsWith('.localhost'));
  const app = local ? 'http://localhost:5173' : new URL(trustedApi).origin;
  const expected = `${app}/site-confirm?org=${encodeURIComponent(orgId)}&id=${encodeURIComponent(confirmationId)}`;
  return confirmationId && confirmUrl === expected ? { confirmationId, confirmUrl, kind } : null;
}

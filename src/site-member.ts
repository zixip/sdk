/**
 * `Zixip.forSite()` on a private site that declares access (ADR-0027 §2): the same client and
 * resource methods as with a key, sent as the signed-in member through the site's own
 * `/_zixip/…`, with no key in the page. The page's `<meta name="zixip-access">` says what the site
 * declared; calls the server would refuse anyway are refused here first, and writes wait for a
 * real user gesture. The server enforces every rule itself: this only gives clearer errors.
 */
import { checkSiteOptions } from './site-options.ts';
import { BASE_URLS } from './base.ts';
import { PermissionError, ZixipError } from './errors.ts';
import { HttpClient, type RequestOptions, type RequestSpec } from './http.ts';

/** A route a private site's code may call (the API's `SITE_ROUTES`; a test keeps them equal). */
export interface SiteMemberRoute {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Under the API base: `/orgs/:orgId/contacts`. */
  pattern: string;
  /** The permission the site must declare; null for any member (`me`). */
  permission: string | null;
}

const read = (pattern: string, permission: string | null = 'lead:read'): SiteMemberRoute => ({
  method: 'GET',
  pattern,
  permission,
});
const write = (
  method: SiteMemberRoute['method'],
  pattern: string,
  permission = 'lead:write',
): SiteMemberRoute => ({ method, pattern, permission });

/** What site code may call today: who the member is, and reading and changing the CRM. */
export const SITE_MEMBER_ROUTES: readonly SiteMemberRoute[] = [
  read('/orgs/:orgId/me', null),
  read('/orgs/:orgId/site-confirmations/:confirmationId/status', null),
  read('/orgs/:orgId/record-collections', 'record:read'),
  read('/orgs/:orgId/record-collections/:collectionId/records', 'record:read'),
  read('/orgs/:orgId/records/:recordId', 'record:read'),
  write('PATCH', '/orgs/:orgId/records/:recordId', 'record:write'),
  read('/orgs/:orgId/contacts'),
  read('/orgs/:orgId/contacts/:contactId'),
  read('/orgs/:orgId/contacts/tags'),
  read('/orgs/:orgId/contacts/stages'),
  read('/orgs/:orgId/contact-stages'),
  read('/orgs/:orgId/crm/members'),
  write('PUT', '/orgs/:orgId/contacts/:contactId'),
  write('PUT', '/orgs/:orgId/contacts/:contactId/stage'),
  write('POST', '/orgs/:orgId/contacts/:contactId/notes'),
  write('PUT', '/orgs/:orgId/contacts/:contactId/notes/:noteId'),
  write('POST', '/orgs/:orgId/contacts/:contactId/activities'),
  // These and the other confirmed ones below run once the member confirms in Zixip.
  write('POST', '/orgs/:orgId/contacts/:contactId/emails'),
  write('DELETE', '/orgs/:orgId/contacts/:contactId/notes/:noteId'),
  write('DELETE', '/orgs/:orgId/contacts/:contactId'),
  read('/orgs/:orgId/tasks'),
  read('/orgs/:orgId/tasks/counts'),
  read('/orgs/:orgId/tasks/:taskId'),
  write('POST', '/orgs/:orgId/tasks'),
  write('PATCH', '/orgs/:orgId/tasks/:taskId'),
  write('POST', '/orgs/:orgId/tasks/:taskId/complete'),
  write('DELETE', '/orgs/:orgId/tasks/:taskId'),
  read('/orgs/:orgId/deals'),
  read('/orgs/:orgId/deals/pipeline'),
  read('/orgs/:orgId/deals/:dealId'),
  write('POST', '/orgs/:orgId/deals'),
  write('PATCH', '/orgs/:orgId/deals/:dealId'),
  write('PUT', '/orgs/:orgId/deals/:dealId/stage'),
  write('DELETE', '/orgs/:orgId/deals/:dealId'),
  read('/orgs/:orgId/inbox'),
  write('POST', '/orgs/:orgId/inbox/assign'),
  write('POST', '/orgs/:orgId/inbox/status'),
  read('/orgs/:orgId/links', 'link:read'),
  read('/orgs/:orgId/links/:linkId', 'link:read'),
  write('PATCH', '/orgs/:orgId/links/:linkId', 'link:write'),
  write('POST', '/orgs/:orgId/links', 'link:write'),
  write('PUT', '/orgs/:orgId/links/:linkId/target', 'link:publish'),
  write('PUT', '/orgs/:orgId/links/:linkId/routing', 'link:publish'),
  write('POST', '/orgs/:orgId/links/:linkId/archive', 'link:publish'),
  read('/orgs/:orgId/pages', 'page:read'),
  read('/orgs/:orgId/pages/:pageId', 'page:read'),
  write('PUT', '/orgs/:orgId/pages/:pageId/status', 'page:publish'),
];

/** The signed-in member, as `zixip.me()` returns them. */
export interface SiteMember {
  /** Their display name (null when they never set one). */
  name: string | null;
  /** Their role in the workspace: `owner`, `admin`, `editor`, `viewer`, `sales`, `worker`, … */
  role: string;
  orgId: string;
  /** The workspace's name. */
  workspace: string;
  /**
   * What this page may do as them: their role's permissions within what the site declared and
   * what its deployer and publisher hold. Hide what isn't here instead of showing an error.
   */
  can: string[];
}

/** Ids in these paths are UUIDs: `/contacts/:contactId` never matches `/contacts/export.csv`. */
const compiled = SITE_MEMBER_ROUTES.map((route) => ({
  route,
  re: new RegExp(
    `^${route.pattern
      .split('/')
      .map((part) => (part.startsWith(':') ? '[0-9a-fA-F-]{36}' : part))
      .join('/')}$`,
  ),
}));

/** Paths outside `/orgs/{org}` the member client may still use (the site's own form posts). */
const SITE_PATHS = new Set(['/me', '/capture']);

const RELOADED_KEY = 'zixip:member-reload';
/** A second sign-in error this soon after reloading for one is thrown instead (no loops). */
const RELOAD_WINDOW_MS = 60_000;

/** A `confirmation_required` answer: what to open, and what to poll. */
export interface Pending {
  confirmationId: string;
  confirmUrl: string;
  kind: string;
}

interface UserActivationLike {
  hasBeenActive?: boolean;
}

/** Whether the page has had a real click or key press (`navigator.userActivation`). */
function hasUserGesture(): boolean {
  const activation = (globalThis as { navigator?: { userActivation?: UserActivationLike } })
    .navigator?.userActivation;
  return activation?.hasBeenActive === true;
}

/**
 * Reloads the page once, so the sign-in flow (and the consent screen, when a version with new
 * access is live) brings the member back. False when it already did so a moment ago.
 */
function reloadOnce(): boolean {
  const g = globalThis as {
    location?: { reload(): void };
    sessionStorage?: { getItem(k: string): string | null; setItem(k: string, v: string): void };
  };
  if (!g.location) return false;
  try {
    const last = Number(g.sessionStorage?.getItem(RELOADED_KEY) ?? 0);
    if (Date.now() - last < RELOAD_WINDOW_MS) return false;
    g.sessionStorage?.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    // Storage blocked: still reload; the sign-in flow ends any loop.
  }
  g.location.reload();
  return true;
}

/** The transport for a member client: checks each call against the declared access first. */
export class SiteMemberHttpClient extends HttpClient {
  readonly access: ReadonlySet<string>;

  constructor(base: HttpClient, access: readonly string[], version = '') {
    super({
      ...base.config,
      // The edge refuses member calls without it: a cross-origin page can't send it unasked. The
      // page's version: only the live version's pages are answered (a stale tab reloads).
      headers: { ...base.config.headers, 'x-zixip-sdk': '1', 'x-zixip-version': version },
      credentials: 'same-origin',
    });
    const origin = (globalThis as { location?: { origin?: string } }).location?.origin;
    if (origin && base.config.baseUrl !== `${origin}/_zixip`)
      throw new TypeError('Member calls must use this site’s own /_zixip endpoint');
    this.access = new Set(access);
  }

  override async request<T>(spec: RequestSpec, options: RequestOptions = {}): Promise<T> {
    checkSiteOptions(options);
    this.precheck(spec);
    // The member API requires a bounded links page, including for links.list() and its iterator.
    if (spec.method === 'GET' && spec.path.endsWith('/links') && spec.query?.limit == null) {
      spec = { ...spec, query: { ...spec.query, limit: 200 } };
    }
    // Writes carry an Idempotency-Key (the API keeps one per member and site), so a retry after
    // a lost answer, a 429 or a confirmation never runs a change twice.
    const keyed = spec.method === 'POST' || spec.method === 'PATCH';
    // Every change is JSON from a site, a body-less one too (DELETE, archive).
    const json =
      spec.method !== 'GET' && spec.body === undefined && spec.rawBody === undefined
        ? { ...spec, body: {} }
        : spec;
    const call = keyed ? { ...json, autoIdempotencyKey: true } : json;
    const opts = keyed
      ? { ...options, idempotencyKey: options.idempotencyKey ?? crypto.randomUUID() }
      : options;
    try {
      return await super.request<T>(call, opts);
    } catch (error) {
      if (
        error instanceof ZixipError &&
        (error.code === 'signin_required' || error.code === 'consent_required') &&
        reloadOnce()
      ) {
        // The page is going away; the promise never settles so nothing runs on a stale state.
        return new Promise<T>(() => {});
      }
      if (
        spec.method !== 'GET' &&
        error instanceof ZixipError &&
        error.code === 'confirmation_required'
      ) {
        // Loaded only when a page needs it (src/site-confirm.ts).
        const { confirmationOf, waitForConfirmation } = await import('./site-confirm.ts');
        const org = /^\/orgs\/([^/]+)\//.exec(spec.path)?.[1] ?? '';
        const pending = confirmationOf(error.details, org, this.config.baseUrl, BASE_URLS.zixip);
        if (!pending) throw error;
        await waitForConfirmation(
          pending,
          (path) =>
            super.request<{ confirmation: { status: string } }>({
              method: 'GET',
              path: `/orgs/${org}${path}`,
            }),
          (code, message) => new ZixipError({ status: 409, code, message }),
        );
        // Allowed: the same call again, with the same Idempotency-Key.
        return this.request<T>(spec, opts);
      }
      throw error;
    }
  }

  private precheck(spec: RequestSpec): void {
    // A page another window opened (and still holds) doesn't act as the member: that window could
    // drive it. The edge's COOP cuts such openers where browsers allow it (ADR-0027 §8); this
    // covers the rest of the page's own calls.
    if ((globalThis as { opener?: unknown }).opener) {
      throw new PermissionError({
        code: 'opened_by_another_page',
        message:
          'This page was opened by another window, so it can’t act as you: open the site from its address',
      });
    }
    // Writes wait for a real click or key press: a link can open the page, not act through it.
    // (The site's own form posts have their submit.)
    if (spec.method !== 'GET' && spec.path !== '/capture' && !hasUserGesture()) {
      throw new PermissionError({
        code: 'user_gesture_required',
        message:
          'Changes from a site need a click or key press first: call this from an event handler',
      });
    }
    if (SITE_PATHS.has(spec.path)) return;
    const route = spec.path.startsWith('/orgs/')
      ? compiled.find((c) => c.route.method === spec.method && c.re.test(spec.path))?.route
      : undefined;
    if (!route) {
      throw new PermissionError({
        code: 'not_available_on_sites',
        message: `${spec.method} ${spec.path} can't be called from a site's code: use it from the dashboard or with an API key`,
      });
    }
    if (route.permission && !this.access.has(route.permission)) {
      throw new PermissionError({
        code: 'not_declared',
        message: `This site didn't declare "${route.permission}": deploy it with access: ['${route.permission}']`,
        details: { permission: route.permission },
      });
    }
  }
}

import { SITE_MEMBER_ROUTES } from './site-member.ts';

/** Keep the publisher's permissions in sync with the member API. */
export function siteAccessProblem(access: readonly string[]): string | undefined {
  const allowed = new Set(SITE_MEMBER_ROUTES.flatMap((route) => route.permission ?? []));
  if (access.includes('record:write') && !access.includes('record:read'))
    return 'Add record:read to view assigned records before updating them';
  if (access.some((permission) => !allowed.has(permission))) {
    return `Use only these site permissions: ${[...allowed].join(', ')}`;
  }
  return undefined;
}

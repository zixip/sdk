/**
 * Everything `@zixip/sdk` exports except the QR encoder (index.ts adds it): what the browser's
 * `client` module is built from, so the API client doesn't carry QR code drawing.
 */
export { BASE_URLS, VERSION, Zixip, createClient, siteMeta } from './client.ts';
export type {
  MetaDocument,
  ResourceUsage,
  SiteMeta,
  Usage,
  UsageResource,
  WhoAmI,
  ZixipOptions,
} from './client.ts';
export * from './errors.ts';
export { SITE_MEMBER_ROUTES } from './site-member.ts';
export type { SiteMember, SiteMemberRoute } from './site-member.ts';
export { buildQuery } from './http.ts';
export type {
  FetchLike,
  HttpMethod,
  Query,
  QueryPrimitive,
  QueryValue,
  RequestOptions,
  RequestSpec,
} from './http.ts';
export { PagePromise } from './pagination.ts';
export type { Page, PageFetcher } from './pagination.ts';
export { APIResource } from './resource.ts';
export type { ClientCore } from './resource.ts';
export * from './types.ts';
export { verifyWebhook } from './client.ts';
export type * from './webhooks-verify.ts';

export * from './resources/analytics.ts';
export * from './resources/apiKeys.ts';
export * from './resources/assets.ts';
export * from './resources/billing.ts';
export * from './resources/bookings.ts';
export * from './resources/broadcasts.ts';
export * from './resources/contactStages.ts';
export * from './resources/inbox.ts';
export * from './resources/claims.ts';
export * from './resources/contacts.ts';
export * from './resources/deals.ts';
export * from './resources/domains.ts';
export * from './resources/exports.ts';
export * from './resources/formFiles.ts';
export * from './resources/push.ts';
export * from './resources/inventory.ts';
export * from './resources/leads.ts';
export * from './resources/links.ts';
export * from './resources/mail.ts';
export * from './resources/orders.ts';
export * from './resources/pages.ts';
export * from './resources/products.ts';
export * from './resources/records.ts';
export * from './resources/shop.ts';
export * from './resources/sites.ts';
export * from './resources/tasks.ts';
export * from './resources/team.ts';
export * from './resources/transfers.ts';
export * from './resources/webhooks.ts';

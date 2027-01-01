/**
 * The workspace's plan and subscription (Zixip). Reading needs `billing:read`, checkout and the
 * portal `billing:manage`: signed-in owners only, never an API key.
 */
import { type RequestOptions, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';

export type PaidPlan = 'starter' | 'pro' | 'business';
export type BillingPeriod = 'monthly' | 'yearly';
/** The limits `usage` reports (what the workspace uses of its plan). */
export type LimitKey =
  | 'links.max'
  | 'qr.dynamic.max'
  | 'pages.max'
  | 'forms.max'
  | 'contacts.max'
  | 'customers.monthly_max'
  | 'products.max'
  | 'sites.max'
  | 'sites.storage_mb'
  | 'bookings.services.max'
  | 'bookings.monthly_max'
  | 'bookings.staff.max'
  | 'mail.monthly_max'
  | 'seats.max'
  | 'domains.custom.max'
  | 'visits.monthly'
  | (string & {});

/**
 * What can be bought on top of a paid plan, monthly (packages/commands plans.ts `ADD_ONS`): more
 * links, names, emails, custom domains, websites, contacts, active customers, visits, seats, bookings, people to
 * book with, form file storage. New ones may appear; read `addOns` for what each adds and costs.
 */
export type AddOnName =
  | 'links'
  | 'names'
  | 'emails'
  | 'domains'
  | 'sites'
  | 'contacts'
  | 'customerAccounts'
  | 'visits'
  | 'seats'
  | 'bookings'
  | 'bookingStaff'
  | 'fileStorage'
  | (string & {});

/** Every plan, cheapest first. */
export type PlanCode = 'free' | PaidPlan;

/**
 * A subscription's state. `active`, `trialing` and `past_due` keep the plan (past_due: update the
 * card); `canceled`, `incomplete`, `incomplete_expired` and `unpaid` don't.
 */
export type SubscriptionStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'incomplete'
  | 'incomplete_expired'
  | 'unpaid';

export interface BillingSummary {
  plan: PlanCode;
  subscription: {
    plan: string;
    status: SubscriptionStatus | (string & {});
    currentPeriodEnd: IsoDateTime | null;
    cancelAtPeriodEnd: boolean;
  } | null;
  usage: Partial<Record<LimitKey, { used: number; max: number }>>;
  /** USD per month, by plan and billing period. */
  prices: Record<PlanCode, Record<BillingPeriod, number>>;
  /**
   * Each plan's limits and features as sold today (`links.max`, `sites.publish`, `mail.monthly_max`,
   * `products.max`…). Only forms and site views use 1,000,000 to indicate unlimited usage.
   */
  plans: Record<PlanCode, Record<string, unknown>>;
  /** Sold on top of a plan: each unit adds `size` (250 links, 1 name…) to `key` for `monthlyUsd`. */
  addOns: Record<AddOnName, { key: string; size: number; monthlyUsd: number }>;
  /** The add-ons on sale on this server (charged with the plan at the end of each month). */
  addOnsForSale: AddOnName[];
  /** Units of each add-on the workspace has now. */
  addOnUnits: Partial<Record<AddOnName, number>>;
  /** Upgrades are possible on this host. */
  available: boolean;
  canManage: boolean;
}

/** `zixip.billing`. Signed-in session only. */
export class Billing extends APIResource {
  /** The plan, subscription, usage against limits and prices. */
  get(options?: RequestOptions): Promise<BillingSummary> {
    return this.getJson('/billing', undefined, options);
  }

  /**
   * A hosted checkout for a paid plan: send the person to `url`. `ConflictError` (`subscribed`)
   * when the workspace already pays (use `portal` to change plan), 503 `billing_unavailable` when
   * this server has no checkout, `PermissionError` for API keys.
   */
  checkout(
    input: { plan: PaidPlan; period: BillingPeriod },
    options?: RequestOptions,
  ): Promise<{ url: string }> {
    return this.send('POST', '/billing/checkout', { body: input }, options);
  }

  /**
   * How many units of an add-on the workspace has (0 removes it). It applies at once and is
   * charged with the plan at the end of the month. Only on a paid plan (`EntitlementError`,
   * `reason` `no_plan`), only add-ons in `addOnsForSale` (503 `billing_unavailable` otherwise),
   * owners only (`billing:manage`).
   * @example await zixip.billing.setAddOn('bookings', 1); // +1,000 bookings a month
   */
  setAddOn(
    addOn: AddOnName,
    units: number,
    options?: RequestOptions,
  ): Promise<{ addOn: AddOnName; units: number }> {
    return this.send('PUT', path`/billing/add-ons/${addOn}`, { body: { units } }, options);
  }

  /** The customer portal (change plan, card, cancel, invoices): send the person to `url`. */
  portal(options?: RequestOptions): Promise<{ url: string }> {
    return this.send('POST', '/billing/portal', {}, options);
  }
}

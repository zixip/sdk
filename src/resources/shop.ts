/**
 * How your workspace sells (ADR-0022), for every shop on your pages and your sites' carts:
 * online payment on your own Stripe account (buyers pay you directly; Zixip never holds the money
 * and takes no fee), delivery with its fee, pickup, and discount codes.
 *
 * Reading needs `page:read`; changing settings and coupons `page:publish`. Connecting Stripe is
 * the owner's, signed in, in the dashboard (Sales → Payments): it decides where buyers' money goes.
 * Online payments are on Starter and up (`EntitlementError` otherwise); coupons count toward
 * `coupons.max`.
 */
import { type RequestOptions, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';

/** A shop's hand-over channel (what a shop block's `checkout` holds). */
export type ShopHandover =
  | { via: 'whatsapp'; whatsapp: string }
  | { via: 'sms'; phone: string }
  | { via: 'link'; url: string }
  | { via: 'email'; email: string };

export interface ShopSettings {
  /** `off`; `also`: "Pay now" next to the shop's own channel; `only`: pay online only. */
  online: 'off' | 'also' | 'only';
  delivery: boolean;
  /** Major units of `deliveryCurrency`; 0 is free delivery. */
  deliveryFee: number;
  deliveryFeeText: string;
  deliveryCurrency: string;
  /** Areas, times, minimums (up to 300 characters). */
  deliveryNote: string;
  pickup: boolean;
  /** Where and when to pick up. */
  pickupNote: string;
  /** Where a site cart's order goes when it isn't paid online; null: online only. */
  siteCheckout: ShopHandover | null;
}

export type ShopSettingsInput = Partial<Omit<ShopSettings, 'deliveryFeeText'>>;

export interface Coupon {
  id: string;
  /** Upper case; buyers may type it in any case. */
  code: string;
  kind: 'percent' | 'fixed';
  /** 1–100, for `percent`. */
  percent: number | null;
  /** Major units of `currency`, for `fixed`. */
  amount: number | null;
  currency: string | null;
  /** `20%` or `$5`. */
  valueText: string;
  expiresAt: IsoDateTime | null;
  maxUses: number | null;
  /** Orders placed with it (an online checkout never paid gives its use back). */
  uses: number;
  active: boolean;
  /** Buyers can use it now (active, not expired, uses left). */
  usable: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface CouponInput {
  /** 2–32 letters, digits, `-` or `_`. */
  code: string;
  kind: 'percent' | 'fixed';
  percent?: number | null;
  amount?: number | null;
  currency?: string | null;
  expiresAt?: IsoDateTime | null;
  maxUses?: number | null;
  active?: boolean;
}

export interface CouponList {
  coupons: Coupon[];
  used: number;
  max: number;
  canWrite: boolean;
}

/** Whether the workspace takes payments online, and the Stripe account it's connected to. */
export interface PaymentsStatus {
  /** Zixip takes payments on this server. */
  available: boolean;
  /** The plan includes online payments (Starter and up). */
  included: boolean;
  provider: 'stripe';
  account: {
    id: string;
    name: string;
    livemode: boolean;
    /** Stripe says the account can take payments now. */
    chargesEnabled: boolean;
    country: string | null;
    currency: string | null;
    connectedAt: IsoDateTime;
  } | null;
  /** The caller may connect or disconnect (the owner, signed in). */
  canConnect: boolean;
}

/** `zixip.shop`: payments, delivery, pickup and coupons for your shops. */
export class Shop extends APIResource {
  /** @example const { online, delivery } = await zixip.shop.settings(); */
  async settings(options?: RequestOptions): Promise<ShopSettings> {
    const res = await this.getJson<{ settings: ShopSettings }>(
      '/shop/settings',
      undefined,
      options,
    );
    return res.settings;
  }

  /**
   * Changes the settings given. Turning `online` on needs Stripe connected (`ConflictError`
   * otherwise) and Starter or up.
   * @example await zixip.shop.updateSettings({ delivery: true, deliveryFee: 5, deliveryCurrency: 'USD', pickup: true, pickupNote: 'Calle 10 #5-20, 9am–6pm' });
   */
  async updateSettings(input: ShopSettingsInput, options?: RequestOptions): Promise<ShopSettings> {
    const res = await this.send<{ settings: ShopSettings }>(
      'PUT',
      '/shop/settings',
      { body: input },
      options,
    );
    return res.settings;
  }

  /** Whether payments can be taken online and the connected Stripe account. */
  async payments(options?: RequestOptions): Promise<PaymentsStatus> {
    const res = await this.getJson<{ payments: PaymentsStatus }>('/payments', undefined, options);
    return res.payments;
  }

  readonly coupons = {
    /** @example const { coupons } = await zixip.shop.coupons.list(); */
    list: (options?: RequestOptions): Promise<CouponList> =>
      this.getJson<CouponList>('/coupons', undefined, options),
    /**
     * @example await zixip.shop.coupons.create({ code: 'SPRING', kind: 'percent', percent: 15, maxUses: 100 });
     * @example await zixip.shop.coupons.create({ code: 'WELCOME5', kind: 'fixed', amount: 5, currency: 'USD' });
     */
    create: async (input: CouponInput, options?: RequestOptions): Promise<Coupon> =>
      (await this.send<{ coupon: Coupon }>('POST', '/coupons', { body: input }, options)).coupon,
    update: async (
      couponId: string,
      input: Partial<CouponInput>,
      options?: RequestOptions,
    ): Promise<Coupon> =>
      (
        await this.send<{ coupon: Coupon }>(
          'PATCH',
          path`/coupons/${couponId}`,
          { body: input },
          options,
        )
      ).coupon,
    /** Orders that used it keep its code. */
    delete: async (couponId: string, options?: RequestOptions): Promise<void> => {
      await this.send('DELETE', path`/coupons/${couponId}`, {}, options);
    },
  };
}

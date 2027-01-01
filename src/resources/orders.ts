/**
 * Zixip Sales: orders placed on a shop block (a page fed live from Inventory) or a site's cart.
 * Each order is what the buyer put in the cart, handed to you on WhatsApp, your own checkout page
 * or email, or paid online on your own Stripe account (`channel: 'online'`: the money goes to you;
 * Zixip never holds it). Move it as it happens: `confirmed` takes counted stock out of Inventory,
 * `paid` too (if it wasn't confirmed yet). Before dispatch, cancellation restores counted stock.
 * After dispatch, only an inspected return can restore stock. Refunds do not restock items.
 *
 * Orders hold the buyer's details: reading needs `lead:read`, moving them `lead:write`.
 * Errors: `ConflictError` (confirming when stock ran out: `details.productId`, `details.stock`),
 * `NotFoundError`.
 */
import { type RequestOptions, path } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';

export type OrderStatus = 'new' | 'confirmed' | 'paid' | 'cancelled';
/** Where the shop handed the order over; `online`: paid on your Stripe. */
export type OrderChannel = 'whatsapp' | 'sms' | 'link' | 'email' | 'online';
/**
 * Where its money stands: `none` (handed over: you're paid your own way), or online `pending`
 * (the buyer is on the checkout), `paid`, `partially_refunded`, `refunded`, `expired` or `failed`
 * (never paid). Orders still `pending` or `expired` are abandoned checkouts: lists leave them out
 * unless you ask for them by `payment`.
 */
export type OrderPayment =
  | 'none'
  | 'pending'
  | 'paid'
  | 'partially_refunded'
  | 'refunded'
  | 'expired'
  | 'failed';
/** How the buyer gets it. */
export type OrderFulfilment = 'none' | 'delivery' | 'pickup';

export type OrderStage = 'waiting' | 'preparing' | 'ready' | 'shipped' | 'delivered' | 'collected';
export type OrderAttention = 'balance_due' | 'refund_due' | 'requests' | 'inspection';
export type OrderTender = 'cash' | 'card' | 'transfer' | 'other';
/** Zero-based positions in this order's immutable list of lines. */
export type OrderQuantity = { line: number; qty: number };
export type OrderChange =
  | { action: 'preparing' | 'ready' }
  | { action: 'shipped'; quantities: OrderQuantity[]; tracking?: string }
  | {
      action: 'delivered' | 'collected' | 'return_received' | 'return_declined';
      quantities: OrderQuantity[];
    }
  | { action: 'inspected'; quantities: (OrderQuantity & { restock: number })[] }
  | { action: 'payment' | 'refund'; amountMinor: number; method: OrderTender; reference?: string }
  | { action: 'credit'; amountMinor: number; reference?: string }
  | { action: 'reverse'; entryVersion: number };
export type OrderUpdate = { version: number; change: OrderChange };
export interface OrderAmounts {
  state:
    | 'unpriced'
    | 'unpaid'
    | 'partial'
    | 'paid'
    | 'refund_due'
    | 'refunded'
    | 'partially_refunded'
    | 'void';
  /** All balance fields are integer minor units. dueMinor is null for an unpriced line. */
  receivedMinor: number;
  refundedMinor: number;
  creditedMinor: number;
  netMinor: number;
  dueMinor: number | null;
  refundDueMinor: number;
}
export interface OrderActivity {
  version: number;
  action: OrderChange['action'] | OrderStatus | 'return_requested';
  at: string;
  actor: 'user' | 'staff' | 'customer' | 'system' | 'ai' | 'api_key';
  actorId: string | null;
  quantities?: (OrderQuantity & { restock?: number })[];
  tracking?: string;
  reference: string | null;
  amountMinor?: number;
  method?: OrderTender;
  reversed?: 'payment' | 'refund' | 'credit';
  reversedVersion?: number;
}
export interface OrderUnits {
  shipped: number;
  completed: number;
  requested: number;
  declined: number;
  returned: number;
  inspected: number;
  restocked: number;
}

export interface OrderLine {
  progress: OrderUnits;
  /** Counted stock that can still be recovered through inspection. */
  restockable: number;
  productId: string;
  /** The variant ordered, and its name then (`M / Red`). */
  variantId: string | null;
  variant: string | null;
  sku: string | null;
  name: string;
  qty: number;
  /** Unit price in major units when ordered (later price changes don't move it); null: no price. */
  unitPrice: number | null;
  /** The line's total as people read it (`$25`); '' without a price. */
  totalText: string;
  /** Paid online when this many units weren't in stock: refund or restock. */
  short: number;
}

export interface Order {
  id: string;
  version: number;
  stage: OrderStage;
  balance: OrderAmounts;
  /** Returned by get and update. Newest first, up to 30 entries. */
  history?: { events: OrderActivity[]; nextVersion: number | null; reversible?: OrderActivity };
  /** #1, #2… per workspace: what the buyer's message says. */
  number: number;
  status: OrderStatus;
  channel: OrderChannel;
  items: OrderLine[];
  currency: string;
  /** Major units: what the buyer pays (items − discount + delivery). */
  total: number;
  totalText: string;
  /** Major units: the priced lines' sum, the coupon's discount and the delivery fee. */
  subtotal: number;
  discount: number;
  delivery: number;
  /** The coupon code used, as it was. */
  coupon: string | null;
  fulfilment: OrderFulfilment;
  payment: OrderPayment;
  /** Major units refunded so far. */
  refunded: number;
  /** The buyer, as they gave it (empty when the shop doesn't ask, or after erasure). */
  customer: {
    name: string;
    phone: string | null;
    note: string;
    email: string | null;
    /** Where to deliver. */
    address: string;
  };
  /** Their contact in the CRM, when they gave a name or phone. */
  contactId: string | null;
  /** The page whose shop took it (null once the page is gone, or for a site's cart). */
  page: { id: string; title: string; slug: string } | null;
  /** The hosted site whose cart took it. */
  siteId: string | null;
  /** Counted stock is out of Inventory for it (confirmed or paid). */
  stockTaken: boolean;
  confirmedAt: IsoDateTime | null;
  paidAt: IsoDateTime | null;
  cancelledAt: IsoDateTime | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface OrderListParams {
  stage?: OrderStage;
  attention?: OrderAttention;
  status?: OrderStatus;
  /** Only orders whose money stands so (`pending` or `expired` shows abandoned checkouts). */
  payment?: OrderPayment;
  /** Only this page's shop. */
  pageId?: string;
  /** Matches the number, the buyer's name or phone, and product names. */
  q?: string;
  /** Page size, 1–200 (default 50). */
  limit?: number;
  cursor?: string;
}

export interface OrderPage extends Page<Order> {
  canWrite: boolean;
}

/** Sales over a window: orders by status, and money from confirmed and paid ones. */
export interface SalesSummary {
  since: IsoDateTime;
  orders: number;
  byStatus: Record<OrderStatus, number>;
  /** Confirmed + paid, per currency (most orders have one). */
  revenue: { currency: string; total: number; totalText: string }[];
  /** Priced orders placed in this period. Minor units by currency, including cancelled deposits still owed. */
  balances: ({ currency: string } & Omit<OrderAmounts, 'state' | 'dueMinor'> & {
      dueMinor: number;
    })[];
  /** Most ordered products (not cancelled), by units. */
  top: { productId: string; name: string; qty: number }[];
  /** Orders per day (UTC), oldest first. */
  days: { day: string; orders: number }[];
}

/** `zixip.orders`: Sales from shop pages. */
export class Orders extends APIResource {
  /**
   * Orders, newest first.
   * @example const fresh = await zixip.orders.list({ status: 'new' }).toArray();
   */
  list(params: OrderListParams = {}, options?: RequestOptions): PagePromise<Order, OrderPage> {
    return this.paginate<Order, OrderPage>(async (cursor) => {
      const res = await this.getJson<{
        orders: Order[];
        nextCursor: string | null;
        canWrite: boolean;
      }>('/orders', { ...params, cursor: cursor ?? params.cursor }, options);
      return {
        data: res.orders,
        nextCursor: res.nextCursor,
        hasMore: res.nextCursor !== null,
        canWrite: res.canWrite,
      };
    });
  }

  /**
   * Every order, newest first, as CSV (UTF-8 with a byte-order mark, formula-safe cells).
   * @example await Bun.write('orders.csv', await zixip.orders.exportCsv());
   */
  exportCsv(options?: RequestOptions): Promise<string> {
    return this.send<string>('GET', '/orders/export.csv', { responseType: 'text' }, options);
  }

  async get(
    orderId: string,
    options?: RequestOptions & { beforeVersion?: number },
  ): Promise<Order> {
    const res = await this.getJson<{ order: Order }>(
      path`/orders/${orderId}`,
      { beforeVersion: options?.beforeVersion },
      options,
    );
    return res.order;
  }

  /**
   * Sales since a date (default: 30 days), optionally for one shop page.
   * @example const { revenue } = await zixip.orders.summary({ days: 7 });
   */
  async summary(
    params: { days?: number; pageId?: string } = {},
    options?: RequestOptions,
  ): Promise<SalesSummary> {
    const res = await this.getJson<{ summary: SalesSummary }>('/orders/summary', params, options);
    return res.summary;
  }

  /** Apply a versioned fulfillment, inspection or bookkeeping entry. Never transfers money. */
  async update(id: string, input: OrderUpdate, options?: RequestOptions): Promise<Order> {
    const result = await this.send<{ order: Order }>(
      'POST',
      path`/orders/${id}/updates`,
      { body: input, autoIdempotencyKey: true },
      options,
    );
    return result.order;
  }

  /**
   * Moves an order. `confirmed` and `paid` take counted stock out of Inventory; `cancelled` and
   * `new` put eligible stock back before dispatch. Use returns after handover.
   * @example await zixip.orders.setStatus(order.id, 'confirmed');
   */
  async setStatus(
    orderId: string,
    status: OrderStatus,
    options?: RequestOptions & { version?: number },
  ): Promise<Order> {
    const res = await this.send<{ order: Order }>(
      'POST',
      path`/orders/${orderId}/status`,
      { body: { status, version: options?.version } },
      options,
    );
    return res.order;
  }
}

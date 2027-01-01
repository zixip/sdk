/**
 * Zixip Bookings: appointments people book on a page's booking block or a hosted site, and the
 * setup behind them: services (a duration, a buffer after, an optional price shown), staff with
 * weekly hours and dated exceptions, and settings (time zone, how far ahead, minimum notice,
 * whether bookings confirm themselves, the reminder). Open times are worked out from the setup and
 * the bookings already made, so two people can never take the same time.
 *
 * Bookings hold customers' details: reading needs `lead:read`; booking, moving, cancelling and the
 * setup need `lead:write`. Errors: `ConflictError` (`details.reason`: `taken` when the time isn't
 * free, `status` for a booking that can't change), `LimitError` (`bookings.services.max`,
 * `bookings.staff.max`, `bookings.monthly_max`), `NotFoundError`.
 */
import { type RequestOptions, path } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import type { IsoDate, IsoDateTime } from '../types.ts';

export type BookingStatus = 'pending' | 'confirmed' | 'cancelled' | 'no_show';
/** Where it was booked. */
export type BookingSource = 'page' | 'site' | 'dashboard' | 'api';

/** `HH:MM`–`HH:MM` (24-hour) on one day. */
export interface BookingSpan {
  from: string;
  to: string;
}

export interface Booking {
  id: string;
  /** #1, #2… per workspace. */
  number: number;
  status: BookingStatus;
  /** The service as booked (later changes to it don't move this). */
  service: {
    id: string;
    name: string;
    durationMinutes: number;
    /** Major units; null without a price shown. */
    price: number | null;
    currency: string | null;
    priceText: string;
  };
  staff: { id: string; name: string };
  startsAt: IsoDateTime;
  endsAt: IsoDateTime;
  /** The zone it was offered in (IANA). */
  timeZone: string;
  /** Empty after the contact was erased. */
  customer: { name: string; email: string | null; phone: string | null; note: string };
  contactId: string | null;
  source: BookingSource;
  /** The page whose booking block took it. */
  page: { id: string; title: string; slug: string } | null;
  siteId: string | null;
  /** The customer's own page (cancel, change time), to share with them. */
  manageUrl: string;
  confirmedAt: IsoDateTime | null;
  cancelledAt: IsoDateTime | null;
  cancelledBy: 'customer' | 'team' | null;
  cancelReason: string;
  /** The team marked it as fake: cancelled, and not counted toward the plan's month. */
  fake: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface BookingListParams {
  /** `upcoming` (not ended yet, soonest first; the default), `past` (latest first) or `all`. */
  view?: 'upcoming' | 'past' | 'all';
  status?: BookingStatus;
  /** Starts at or after (ISO). */
  from?: IsoDateTime;
  /** Starts before (ISO). */
  to?: IsoDateTime;
  staffId?: string;
  contactId?: string;
  /** Matches the number, the customer's name, email or phone, and the service. */
  q?: string;
  /** Page size, 1–200 (default 50). */
  limit?: number;
  cursor?: string;
}

export interface BookingPage extends Page<Booking> {
  canWrite: boolean;
}

export interface BookingCreateParams {
  serviceId: string;
  /** Who takes it; else the first one free. */
  staffId?: string;
  start: IsoDateTime;
  name: string;
  email?: string;
  phone?: string;
  note?: string;
}

export interface BookingService {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  /** After each booking, before the next may start. */
  bufferMinutes: number;
  /** Major units; null shows no price. */
  price: number | null;
  currency: string | null;
  priceText: string;
  /** Who offers it; empty = every staff member. */
  staffIds: string[];
  status: 'active' | 'archived';
}

export interface BookingServiceParams {
  name: string;
  description?: string;
  durationMinutes: number;
  bufferMinutes?: number;
  price?: { amount: number; currency: string } | null;
  staffIds?: string[];
}

export interface BookingStaff {
  id: string;
  name: string;
  /** The workspace member this is, if any. */
  userId: string | null;
  /** Seven days, Monday first, up to three spans each; an empty day is closed. */
  week: BookingSpan[][];
  /** Dated changes: other spans that day, or none (closed). */
  exceptions: { date: IsoDate; spans: BookingSpan[] }[];
  status: 'active' | 'archived';
}

export interface BookingStaffParams {
  name: string;
  userId?: string | null;
  week?: BookingSpan[][];
  exceptions?: { date: IsoDate; spans: BookingSpan[] }[];
}

export interface BookingSettings {
  timeZone: string;
  horizonDays: number;
  noticeMinutes: number;
  stepMinutes: number;
  autoConfirm: boolean;
  /** Hours before; 0 sends no reminder. */
  reminderHours: number;
  /** Customers may cancel or move a booking themselves until this many hours before it. */
  cancelNoticeHours: number;
  replyTo: string | null;
}

/** Everything about how the workspace takes bookings, and what its plan allows. */
export interface BookingSetup {
  /** False until the first service is added (defaults shown meanwhile). */
  ready: boolean;
  settings: BookingSettings;
  services: BookingService[];
  staff: BookingStaff[];
  limits: {
    services: { used: number; max: number };
    staff: { used: number; max: number };
    month: { used: number; max: number };
  };
  canWrite: boolean;
}

export interface BookingSlots {
  timeZone: string;
  days: { date: IsoDate; slots: IsoDateTime[] }[];
}

/** `zixip.bookings`: appointments and the booking setup. */
export class Bookings extends APIResource {
  /**
   * Bookings: upcoming (soonest first) by default.
   * @example const today = await zixip.bookings.list({ from, to }).toArray();
   */
  list(
    params: BookingListParams = {},
    options?: RequestOptions,
  ): PagePromise<Booking, BookingPage> {
    return this.paginate<Booking, BookingPage>(async (cursor) => {
      const res = await this.getJson<{
        bookings: Booking[];
        nextCursor: string | null;
        canWrite: boolean;
      }>('/bookings', { ...params, cursor: cursor ?? params.cursor }, options);
      return {
        data: res.bookings,
        nextCursor: res.nextCursor,
        hasMore: res.nextCursor !== null,
        canWrite: res.canWrite,
      };
    });
  }

  async get(bookingId: string, options?: RequestOptions): Promise<Booking> {
    const res = await this.getJson<{ booking: Booking }>(
      path`/bookings/${bookingId}`,
      undefined,
      options,
    );
    return res.booking;
  }

  /**
   * Books for a customer. The team may book any time that doesn't double-book someone (outside
   * the open hours too); the customer gets the confirmation email when an email is given.
   * @example await zixip.bookings.create({ serviceId, start: '2026-12-10T15:00:00Z', name: 'Ana', email: 'ana@example.com' });
   */
  async create(params: BookingCreateParams, options?: RequestOptions): Promise<Booking> {
    const res = await this.send<{ booking: Booking }>(
      'POST',
      '/bookings',
      { body: params },
      options,
    );
    return res.booking;
  }

  /** Confirms a pending booking (the customer is emailed), or marks a past one a no-show. */
  async setStatus(
    bookingId: string,
    status: 'confirmed' | 'no_show',
    options?: RequestOptions,
  ): Promise<Booking> {
    const res = await this.send<{ booking: Booking }>(
      'POST',
      path`/bookings/${bookingId}/status`,
      { body: { status } },
      options,
    );
    return res.booking;
  }

  /** Moves a booking (and, optionally, to someone else). The customer is emailed. */
  async reschedule(
    bookingId: string,
    params: { start: IsoDateTime; staffId?: string },
    options?: RequestOptions,
  ): Promise<Booking> {
    const res = await this.send<{ booking: Booking }>(
      'POST',
      path`/bookings/${bookingId}/reschedule`,
      { body: params },
      options,
    );
    return res.booking;
  }

  /** Cancels a booking. The customer is emailed (when it hasn't happened yet). */
  async cancel(
    bookingId: string,
    params: { reason?: string } = {},
    options?: RequestOptions,
  ): Promise<Booking> {
    const res = await this.send<{ booking: Booking }>(
      'POST',
      path`/bookings/${bookingId}/cancel`,
      { body: params },
      options,
    );
    return res.booking;
  }

  /**
   * Marks a visitor's booking as fake, before it starts: it's cancelled, its time opens up and it
   * stops counting toward the plan's month. Nobody is emailed.
   */
  async markFake(bookingId: string, options?: RequestOptions): Promise<Booking> {
    const res = await this.send<{ booking: Booking }>(
      'POST',
      path`/bookings/${bookingId}/fake`,
      {},
      options,
    );
    return res.booking;
  }

  /**
   * Open times for a service, from a day (the workspace's zone) for up to 31 days.
   * @example const { days } = await zixip.bookings.slots({ serviceId, from: '2026-12-10', days: 7 });
   */
  async slots(
    params: { serviceId: string; staffId?: string; from?: IsoDate; days?: number },
    options?: RequestOptions,
  ): Promise<BookingSlots> {
    return this.getJson<BookingSlots>('/bookings/slots', params, options);
  }

  /** Settings, services, staff and what the plan allows. */
  async setup(options?: RequestOptions): Promise<BookingSetup> {
    const res = await this.getJson<{ setup: BookingSetup }>('/bookings/setup', undefined, options);
    return res.setup;
  }

  async updateSettings(
    params: Partial<BookingSettings>,
    options?: RequestOptions,
  ): Promise<BookingSetup> {
    const res = await this.send<{ setup: BookingSetup }>(
      'PATCH',
      '/bookings/settings',
      { body: params },
      options,
    );
    return res.setup;
  }

  async createService(
    params: BookingServiceParams,
    options?: RequestOptions,
  ): Promise<BookingService> {
    const res = await this.send<{ service: BookingService }>(
      'POST',
      '/bookings/services',
      { body: params },
      options,
    );
    return res.service;
  }

  /** Changes a service; `status: 'archived'` stops new bookings of it (past ones stay). */
  async updateService(
    serviceId: string,
    params: Partial<BookingServiceParams> & { status?: 'active' | 'archived' },
    options?: RequestOptions,
  ): Promise<BookingService> {
    const res = await this.send<{ service: BookingService }>(
      'PATCH',
      path`/bookings/services/${serviceId}`,
      { body: params },
      options,
    );
    return res.service;
  }

  async createStaff(params: BookingStaffParams, options?: RequestOptions): Promise<BookingStaff> {
    const res = await this.send<{ staff: BookingStaff }>(
      'POST',
      '/bookings/staff',
      { body: params },
      options,
    );
    return res.staff;
  }

  /** Changes someone's hours, exceptions or name; `status: 'archived'` stops new bookings. */
  async updateStaff(
    staffId: string,
    params: Partial<BookingStaffParams> & { status?: 'active' | 'archived' },
    options?: RequestOptions,
  ): Promise<BookingStaff> {
    const res = await this.send<{ staff: BookingStaff }>(
      'PATCH',
      path`/bookings/staff/${staffId}`,
      { body: params },
      options,
    );
    return res.staff;
  }
}

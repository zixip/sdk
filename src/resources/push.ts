/**
 * Push notifications for the signed-in person (ADR-0026): Zixip's own app and anything else
 * running with a signed-in session (`credentials: 'include'`). They belong to a person and a
 * device, not a workspace, so an API key can't use them. Pushes carry no customer data: a short
 * title and a path in the app.
 *
 * @example
 * const state = await zixip.push.get();
 * if (state.publicKey) {
 *   const reg = await navigator.serviceWorker.ready;
 *   const sub = await reg.pushManager.subscribe({
 *     userVisibleOnly: true,
 *     applicationServerKey: state.publicKey,
 *   });
 *   await zixip.push.subscribe(sub.toJSON());
 * }
 */
import { type RequestOptions, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';

/** What can push: new orders, bookings (and cancellations), form messages, due tasks, usage. */
export type PushKind = 'orders' | 'bookings' | 'messages' | 'tasks' | 'usage';

export interface PushDevice {
  id: string;
  /** e.g. "Chrome on Android". */
  label: string;
  createdAt: IsoDateTime;
  lastSeenAt: IsoDateTime;
  /** The device this session subscribed from. */
  thisSession: boolean;
}

export interface PushState {
  /** The VAPID key to subscribe with; null when push isn't set up on this server. */
  publicKey: string | null;
  /** Kinds the person turned off, for every device. */
  muted: PushKind[];
  devices: PushDevice[];
}

/** A browser's `PushSubscription.toJSON()`. */
export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** `zixip.push`: this person's devices and which notifications they get (session only). */
export class Push extends APIResource {
  private me<T>(
    method: 'GET' | 'PUT' | 'POST' | 'DELETE',
    route: string,
    body: unknown,
    options?: RequestOptions,
  ): Promise<T> {
    return this.core.http.request<T>(
      { method, path: `/me/push${route}`, ...(body === undefined ? {} : { body }) },
      options,
    );
  }

  /** Whether push is on here, the kinds turned off and the person's devices. */
  get(options?: RequestOptions): Promise<PushState> {
    return this.me('GET', '', undefined, options);
  }

  /** Saves this device's subscription for this session (on enabling, and on each app start). */
  subscribe(
    subscription: PushSubscriptionInput,
    options?: RequestOptions,
  ): Promise<{ id: string }> {
    return this.me('PUT', '/subscription', subscription, options);
  }

  /** This device stops getting pushes. */
  unsubscribe(endpoint: string, options?: RequestOptions): Promise<{ removed: number }> {
    return this.me('POST', '/subscription/remove', { endpoint }, options);
  }

  /** One of the person's devices stops getting pushes. */
  removeDevice(deviceId: string, options?: RequestOptions): Promise<{ removed: number }> {
    return this.me('DELETE', path`/devices/${deviceId}`, undefined, options);
  }

  /** The kinds to turn off, for every device (an empty list turns everything on). */
  setMuted(muted: PushKind[], options?: RequestOptions): Promise<{ muted: PushKind[] }> {
    return this.me('PUT', '/settings', { muted }, options);
  }

  /** A test push to the person's devices. */
  test(options?: RequestOptions): Promise<{ queued: true }> {
    return this.me('POST', '/test', {}, options);
  }
}

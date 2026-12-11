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
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.push`: this person's devices and which notifications they get (session only). */
export class Push extends APIResource {
    me(method, route, body, options) {
        return this.core.http.request({ method, path: `/me/push${route}`, ...(body === undefined ? {} : { body }) }, options);
    }
    /** Whether push is on here, the kinds turned off and the person's devices. */
    get(options) {
        return this.me('GET', '', undefined, options);
    }
    /** Saves this device's subscription for this session (on enabling, and on each app start). */
    subscribe(subscription, options) {
        return this.me('PUT', '/subscription', subscription, options);
    }
    /** This device stops getting pushes. */
    unsubscribe(endpoint, options) {
        return this.me('POST', '/subscription/remove', { endpoint }, options);
    }
    /** One of the person's devices stops getting pushes. */
    removeDevice(deviceId, options) {
        return this.me('DELETE', path `/devices/${deviceId}`, undefined, options);
    }
    /** The kinds to turn off, for every device (an empty list turns everything on). */
    setMuted(muted, options) {
        return this.me('PUT', '/settings', { muted }, options);
    }
    /** A test push to the person's devices. */
    test(options) {
        return this.me('POST', '/test', {}, options);
    }
}
//# sourceMappingURL=push.js.map
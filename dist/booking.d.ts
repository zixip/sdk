export interface AttachBookingOptions {
    /** Where to render; default every `[data-zixip-booking]` on the page. */
    element?: HTMLElement;
    /** The page's language for the module's words; default the `<html lang>` (en or es). */
    locale?: 'en' | 'es';
    /** The API base, `https://app.zixip.com/api` (default: the site's `<meta name="zixip-api">`). */
    apiUrl?: string;
    fetch?: typeof fetch;
}
/**
 * Renders the booking widget into every `[data-zixip-booking]` (or `options.element`). Resolves
 * once each one is showing its services (or says booking isn't available).
 * @example Zixip.attachBooking();
 */
export declare function attachBooking(options?: AttachBookingOptions): Promise<void>;

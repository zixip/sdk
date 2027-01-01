/**
 * The modules the browser core (`/_zixip/sdk/core.js`) can load, and how a page asks for them. The core
 * is tiny and knows only this table; each module is its own file, fetched the first time a page
 * uses it, and code shared between modules (the HTTP client, errors) is fetched once.
 *
 * To add a module (bookings, payments, …):
 *   1. Write `src/browser/modules/<name>.ts` exporting what pages call (plain functions).
 *   2. List it here: the selector that means a page uses it, the functions `window.Zixip` gets
 *      (each loads the module and calls the export of that name), and optionally a function the
 *      core calls on its own when the selector matches (for modules that set themselves up from
 *      HTML, like `<div data-zixip-booking>`).
 *   3. `bun run browser-script` (regenerates browser-script.gen.ts), then document it in the
 *      README's "Browser modules" table. The size test keeps the core and each module in budget.
 */
export interface BrowserModule {
  /** Elements that mean the page uses the module: the core starts fetching it when it runs. */
  preload?: string;
  /** Async functions put on `window.Zixip`: they load the module, then call its export. */
  calls?: readonly string[];
  /**
   * Sync functions put on `window.Zixip`: they work once the module is loaded
   * (`await Zixip.use('<name>')`) and throw a clear error before.
   */
  sync?: readonly string[];
  /** An export the core calls (no arguments) once the page has loaded, when `preload` matches. */
  auto?: string;
}

export const BROWSER_MODULES = {
  /** Contact forms → the CRM: `<form data-zixip-form>` + `Zixip.attachForms()`. */
  forms: {
    preload: 'form[data-zixip-form]',
    calls: ['attachForms'],
    sync: ['readForm'],
  },
  /**
   * Signatures in those forms (ADR-0023): `<input data-zixip-signature>` gets a pad to draw on
   * by itself; the forms module sends the strokes or the typed name.
   */
  signature: {
    preload: 'input[data-zixip-signature]',
    calls: ['attachSignatures'],
    auto: 'attachSignatures',
  },
  /** Live Inventory on a hosted site: `data-zixip-product(s)` + `Zixip.attachProducts()`. */
  products: {
    preload: '[data-zixip-product],[data-zixip-products]',
    calls: ['products', 'siteProducts', 'attachProducts'],
    sync: ['fillProduct'],
  },
  /**
   * Appointments on a hosted site (ADR-0021): `<div data-zixip-booking>` +
   * `Zixip.attachBooking()`. The element starts the fetch; the page's call renders it.
   */
  booking: {
    preload: '[data-zixip-booking]',
    calls: ['attachBooking'],
  },
  /**
   * A cart on a hosted site (ADR-0022): `[data-zixip-add]` buttons, `[data-zixip-cart-count]`
   * and a `[data-zixip-cart]` checkout (pay online on the seller's Stripe, or hand over). Set up
   * by itself when the page has any of them.
   */
  cart: {
    preload: '[data-zixip-cart],[data-zixip-add],[data-zixip-cart-count]',
    calls: ['attachCart', 'addToCart', 'cartSetup', 'cartQuote', 'cartCheckout'],
    sync: ['cartItems', 'clearCart', 'setCartQty'],
    auto: 'attachCart',
  },
  /**
   * A private site's records as the signed-in member (ADR-0027): `[data-zixip-list]` +
   * `Zixip.attachData()`, text only. It loads the REST client when it reads.
   */
  data: {
    preload: '[data-zixip-list]',
    calls: ['attachData'],
  },
  /** QR codes as SVG, drawn in the page: `await Zixip.use('qr')`, then `Zixip.qrSvg(…)`. */
  qr: {
    sync: ['qrSvg'],
  },
  /** The shared member resources, with the same transport as the REST client. */
  member: {},
  /** The whole REST API client: `new Zixip({ apiKey })` loads it on its first call. */
  client: {
    calls: ['verifyWebhook'],
  },
} as const satisfies Record<string, BrowserModule>;

/** The SDK's error classes, for `error instanceof Zixip.NotFoundError` before a module loads. */
export const ERROR_NAMES: readonly string[] = [
  'ZixipError',
  'AuthenticationError',
  'PermissionError',
  'EntitlementError',
  'NotFoundError',
  'ValidationError',
  'ConflictError',
  'LimitReachedError',
  'RateLimitError',
  'ServerError',
  'ApiConnectionError',
  'TimeoutError',
  'WebhookVerificationError',
];

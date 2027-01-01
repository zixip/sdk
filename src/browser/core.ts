/**
 * The browser core: what `<script src="/_zixip/sdk/core.js">` (on a hosted site) or
 * `<script src="https://app.zixip.com/api/sdk/core.js">` (anywhere else) runs. It puts `window.Zixip` on
 * the page and nothing else; every feature is a module (registry.ts) fetched the first time the
 * page uses it, from `sdk/` next to the script:
 *
 *   Zixip.attachForms();                         // loads `forms`, then attaches the forms
 *   await Zixip.attachProducts();                // loads `products`
 *   await Zixip.use('qr'); Zixip.qrSvg(url);     // loads `qr`, then it's sync
 *   const zixip = new Zixip({ apiKey });         // the API client loads on its first call
 *   await zixip.links.list();
 *
 * Elements a module works on (`<form data-zixip-form>`, `data-zixip-product`) start fetching it as
 * soon as the core runs, so it's usually there by the time the page calls it.
 */
import { BASE_URLS, VERSION, type ZixipOptions, baseUrlOf, siteMeta } from '../base.ts';
import { type ForSiteOptions, siteClientOptions } from '../site-options.ts';
import { qrSvg } from '../qr.ts';
import { BROWSER_MODULES, type BrowserModule, ERROR_NAMES } from './registry.ts';

/** A hash of the modules' build, so a release never mixes with cached modules of another. */
// oxlint-disable-next-line no-underscore-dangle -- a build-time constant (scripts/build-browser.ts)
declare const __ZIXIP_MODULES_VERSION__: string;
// oxlint-disable-next-line no-underscore-dangle -- old sdk.js also supports synchronous QR on first load
declare const __ZIXIP_LEGACY_QR__: boolean;

type Module = Record<string, unknown>;
type Fn = (...args: unknown[]) => unknown;

const MODULES: Record<string, BrowserModule> = BROWSER_MODULES;

/** Errors the core raises itself (an unknown module, a sync helper called before its module). */
class CoreError extends Error {
  override name = 'ZixipError';
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const doc = (globalThis as { document?: Document }).document;
const script = doc?.currentScript;
const loaded: Record<string, Module> = {};
const loading: Record<string, Promise<Module>> = {};

/** `sdk/` next to this script; else the hosted site's own copy, else the API's. */
function moduleBase(): string {
  const src = script && 'src' in script ? script.src : '';
  if (src) return new URL(__ZIXIP_LEGACY_QR__ ? 'sdk/' : '.', src).href;
  return siteMeta() ? `${location.origin}/_zixip/sdk/` : `${BASE_URLS.zixip}/sdk/`;
}

/**
 * Loads one module (or several) and resolves with its exports. Each is fetched once.
 * @example const { qrSvg } = await Zixip.use('qr');
 */
function use(name: string | string[]): Promise<unknown> {
  return Array.isArray(name) ? Promise.all(name.map(load)) : load(name);
}

function load(
  name: 'client' | 'member',
): Promise<typeof import('./modules/client.ts') | typeof import('./modules/member.ts')>;
function load(name: 'forms'): Promise<typeof import('./modules/forms.ts')>;
function load(name: string): Promise<Module>;
function load(name: string): Promise<Module> {
  if (!Object.hasOwn(MODULES, name)) {
    return Promise.reject(
      new CoreError(
        'unknown_module',
        `No Zixip module "${name}": ${Object.keys(MODULES).join(', ')}`,
      ),
    );
  }
  const url = `${moduleBase()}${name}.js?v=${__ZIXIP_MODULES_VERSION__}`;
  return (loading[name] ??= import(url).then(
    (m: Module) => (loaded[name] = m),
    (error: unknown) => {
      delete loading[name];
      throw error;
    },
  ));
}

const notLoaded = (name: string, fn: string) =>
  new CoreError(
    'module_not_loaded',
    `Zixip.${fn}() needs the "${name}" module: await Zixip.use('${name}') first`,
  );

function callable(target: unknown, key: string, args: unknown[]): unknown {
  const method: unknown = Reflect.get(Object(target), key);
  if (typeof method !== 'function') throw new TypeError(`Unknown method ${key}`);
  return Reflect.apply(method, target, args);
}

function iterable(value: unknown): value is AsyncIterable<unknown> {
  return value != null && Symbol.asyncIterator in Object(value);
}

/**
 * What a lazy call returns: awaitable like the real result, and `for await`-able when the real
 * result is a paginated list (`zixip.contacts.list()`), with its helpers (`toArray`, `pages`).
 */
function lazyResult(box: Promise<{ v: unknown }>): unknown {
  const value = () => box.then((b) => b.v);
  return new Proxy(
    {},
    {
      get(_, key) {
        if (key === 'then') return (a?: Fn, b?: Fn) => value().then(a, b);
        if (key === 'catch') return (b?: Fn) => value().catch(b);
        if (key === 'finally') return (f?: () => void) => value().finally(f);
        if (key === Symbol.asyncIterator) {
          return async function* () {
            const { v } = await box;
            if (!iterable(v)) throw new TypeError('Result is not iterable');
            yield* v;
          };
        }
        if (typeof key === 'symbol') return undefined;
        return (...args: unknown[]) =>
          lazyResult(box.then(({ v }) => ({ v: callable(v, key, args) })));
      },
    },
  );
}

/** A client whose methods load the `client` module on first use, then call the real one. */
function lazyClient(options: ZixipOptions): object {
  let real:
    | Promise<{ instance: object; PermissionError: typeof import('../errors.ts').PermissionError }>
    | undefined;
  const member = Boolean(options.siteAccess?.length) && !options.apiKey;
  const client = () =>
    (real ??= load(member ? 'member' : 'client').then((m) => ({
      instance: new m.Zixip(options),
      PermissionError: m.PermissionError,
    })));
  const at = (path: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_, key) => (typeof key === 'symbol' || key === 'then' ? undefined : at([...path, key])),
      apply: (_, __, args: unknown[]) =>
        lazyResult(
          client().then(({ instance: c, PermissionError }) => {
            if (member && !Reflect.has(c, path[0]!)) {
              throw new PermissionError({
                code: 'not_available_on_sites',
                message: 'Unavailable to private tools.',
              });
            }
            let target: object = c;
            for (const key of path.slice(0, -1)) target = Reflect.get(target, key);
            return { v: callable(target, path.at(-1)!, args) };
          }),
        ),
    });
  return new Proxy(
    {},
    {
      get(_, key) {
        if (key === 'baseUrl') return baseUrlOf(options);
        if (key === 'withOrg') return (orgId: string) => lazyClient({ ...options, orgId });
        // A private site's member client, never a key's: attachData refuses any other (the
        // full client is never marked, so a page reads only through this one).
        if (key === Symbol.for('zixip.siteMember')) {
          return member;
        }
        return typeof key === 'symbol' || key === 'then' ? undefined : at([key]);
      },
    },
  );
}

/** `new Zixip({ apiKey })`: the REST client, loaded on its first call. */
// oxlint-disable-next-line typescript/no-extraneous-class -- `new Zixip()` must keep working
class Zixip {
  constructor(options: ZixipOptions = {}) {
    // oxlint-disable-next-line no-constructor-return -- the instance is a lazy stand-in
    return lazyClient(options);
  }
}

const statics: Record<string, unknown> = {
  VERSION,
  BASE_URLS,
  siteMeta,
  use,
  createClient: (options?: ZixipOptions) => lazyClient(options ?? {}),
  /**
   * A client for the hosted site this page is on, from its meta tags (no key). On a private site
   * that declares access, it acts as the signed-in member (ADR-0027). Throws elsewhere.
   */
  forSite(options: ForSiteOptions = {}) {
    const config = siteClientOptions(options);
    if (!config) {
      throw new CoreError('not_a_site', 'Zixip.forSite() requires a Zixip-hosted site');
    }
    return lazyClient(config);
  },
  /** Attaches one form; returns a function that detaches it (works before the module arrives). */
  attachForm(...args: Parameters<typeof import('./modules/forms.ts').attachForm>) {
    let detach: (() => void) | undefined;
    let off = false;
    void load('forms').then((m) => {
      if (!off) detach = m.attachForm(...args);
    });
    return () => {
      off = true;
      detach?.();
    };
  },
};

for (const [name, spec] of Object.entries(MODULES)) {
  for (const fn of spec.calls ?? []) {
    statics[fn] = (...args: unknown[]) => load(name).then((m) => callable(m, fn, args));
  }
  for (const fn of spec.sync ?? []) {
    statics[fn] = (...args: unknown[]) => {
      const m = loaded[name];
      if (!m) throw notLoaded(name, fn);
      return callable(m, fn, args);
    };
  }
}

// Existing sites using sdk.js may draw synchronously. Reuse that copy for use('qr') too.
if (__ZIXIP_LEGACY_QR__) {
  loaded.qr = { qrSvg };
  loading.qr = Promise.resolve(loaded.qr);
}

/** Before a module defines the real class, `instanceof` still answers (for the core's errors). */
const placeholders: Record<string, object> = {};
const placeholder = (name: string) =>
  (placeholders[name] ??= {
    [Symbol.hasInstance]: (value: unknown) =>
      value instanceof CoreError && (name === 'ZixipError' || value.name === name),
  });

/** Anything else a loaded module exports (`Zixip.NotFoundError`, `Zixip.PagePromise`, …). */
const global = new Proxy(Object.assign(Zixip, statics), {
  get(target, key, receiver) {
    if (key in target) return Reflect.get(target, key, receiver);
    if (typeof key !== 'string') return undefined;
    for (const m of Object.values(loaded)) if (key in m) return m[key];
    return ERROR_NAMES.includes(key) ? placeholder(key) : undefined;
  },
});

/** Starts fetching the modules the page's HTML uses, and runs the ones that set themselves up. */
function preload() {
  for (const [name, spec] of Object.entries(MODULES)) {
    if (!spec.preload || loading[name] || !doc?.querySelector(spec.preload)) continue;
    void load(name).then(
      (m) => spec.auto && callable(m, spec.auto, []),
      () => {},
    );
  }
}

const host: typeof globalThis & { Zixip?: { use?: unknown } | typeof global } = globalThis;
// Included twice: the first copy stays (it holds what's loaded).
if (!host.Zixip?.use) {
  host.Zixip = global;
  if (doc) {
    preload();
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', preload);
  }
}

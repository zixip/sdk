/**
 * A cart on a Zixip-hosted site (ADR-0022): add buttons, a count, and a checkout that pays on the
 * seller's own Stripe (Stripe-hosted, no Stripe script here) or hands the order over (WhatsApp, a
 * text, email or the seller's link), whatever the workspace set in Sales. Names, prices and stock
 * come from the site's live Inventory (`/_zixip/products`); what the order costs is always
 * worked out by the API (coupon and delivery included), never here. No key: the site's own origin
 * is its credential. Private sites aren't supported yet.
 *
 *   <article data-zixip-product="TEE-1">
 *     <h3 data-zixip-field="name">T-shirt</h3>
 *     <select data-zixip-variant></select>                <!-- filled with its sizes/colours -->
 *     <button data-zixip-add="TEE-1">Add to cart</button>  <!-- a SKU or product id -->
 *   </article>
 *   <a href="/cart">Cart (<span data-zixip-cart-count>0</span>)</a>
 *   <div data-zixip-cart></div>                           <!-- the cart and its checkout -->
 *   <script src="/_zixip/sdk/core.js"></script>
 *
 * The core loads this module (`/_zixip/sdk/cart.js`) when the page has any of those elements and
 * sets them up by itself. In code: `Zixip.addToCart('TEE-1', { variant: 'M' })`,
 * `Zixip.cartItems()`, `Zixip.clearCart()`, `Zixip.cartQuote()`, `Zixip.cartCheckout({...})`.
 * `zixip:cart` fires on the document whenever the cart changes (detail: items, count). The cart
 * renders plain HTML with `zx-cart-*` classes that take the site's font and colours.
 */
import { siteMeta } from './base.ts';
import { controlStyles, el, formText, saveLabel, saveToAccount } from './dom.ts';
import { type SiteProduct, readProductFeed } from './site-product-feed.ts';

/** One line in the cart: what's kept in the browser. */
export interface CartItem {
  productId: string;
  variantId?: string;
  qty: number;
}

/** A line as the cart shows it, from the live feed. */
export interface CartLine extends CartItem {
  name: string;
  variant: string | null;
  priceText: string;
  available: boolean;
}

/** How the workspace sells (`GET /shop/site`). */
export interface CartSetup {
  pay: 'also' | 'only' | null;
  handover: 'whatsapp' | 'sms' | 'link' | 'email' | null;
  open: boolean;
  delivery: { fee: number; feeText: string; currency: string; note: string } | null;
  pickup: { note: string } | null;
  coupons: boolean;
  customerAccounts?: boolean;
  locale: 'en' | 'es';
}

export interface CartQuote {
  currency: string;
  lines: {
    productId: string;
    variantId: string | null;
    name: string;
    qty: number;
    totalText: string;
  }[];
  subtotal: { amount: number; text: string };
  discount: { amount: number; text: string };
  delivery: { amount: number; text: string };
  total: { amount: number; text: string };
  fulfilment: 'none' | 'delivery' | 'pickup';
  coupon: string | null;
  payable: boolean;
}

/** Why the API refused a quote or checkout (`zixip:error` detail too). */
export type CartProblem =
  | 'empty'
  | 'stock'
  | 'contact'
  | 'closed'
  | 'error'
  | 'coupon'
  | 'address'
  | 'fulfilment'
  | 'payment';

export interface CartCheckoutInput {
  /** Set false for a guest who skips the optional save link. */
  offerAccount?: boolean;
  name?: string;
  phone?: string;
  email?: string;
  note?: string;
  address?: string;
  fulfilment?: 'delivery' | 'pickup';
  coupon?: string;
  /** Pay online on the seller's Stripe (when the shop takes payments). */
  pay?: boolean;
  /** Where the buyer comes back to (default this page). */
  returnUrl?: string;
}

export interface CartOrder {
  number: number;
  online: boolean;
  url: string | null;
  /** If present, offer a separate save link. Never store the invitation or append it to checkout. */
  accountUrl?: string;
}

interface Options {
  /** The API base (default: the site's `<meta name="zixip-api">`). */
  apiUrl?: string;
  fetch?: typeof fetch;
}

const KEY = 'zixip:cart';
const MAX_QTY = 99;

function load(): CartItem[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (i): i is CartItem =>
        typeof i === 'object' &&
        i !== null &&
        typeof i.productId === 'string' &&
        typeof i.qty === 'number' &&
        i.qty > 0,
    );
  } catch {
    return [];
  }
}

function save(items: CartItem[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Private mode or storage off: the cart lives for this page only.
  }
  memory = items;
  const count = items.reduce((n, i) => n + i.qty, 0);
  if (typeof document === 'undefined') return;
  for (const node of document.querySelectorAll('[data-zixip-cart-count]')) {
    node.textContent = String(count);
  }
  document.dispatchEvent(new CustomEvent('zixip:cart', { detail: { items, count } }));
}

let memory: CartItem[] | null = null;
const items = () => (memory ??= load());

let feed: Promise<SiteProduct[]> | null = null;
const products = (options: Options = {}) =>
  (feed ??= readProductFeed({ fetch: options.fetch }).catch(() => {
    feed = null;
    return [];
  }));

function apiOf(options: Options): string {
  const api = (options.apiUrl ?? siteMeta()?.apiUrl)?.replace(/\/+$/, '');
  if (!api) throw new Error('cart: missing zixip-api');
  return api;
}

/** A product by SKU or id, and its variant by id, SKU or name. */
function find(list: readonly SiteProduct[], key: string, variant?: string) {
  const k = key.trim().toLowerCase();
  const product = list.find((p) => p.id === k || p.sku?.toLowerCase() === k);
  if (!product) return null;
  const v = variant?.trim().toLowerCase();
  const found = v
    ? product.variants?.find(
        (x) => x.id === v || x.sku?.toLowerCase() === v || x.name.toLowerCase() === v,
      )
    : undefined;
  return { product, variant: found };
}

/** The cart's lines. */
export function cartItems(): CartItem[] {
  return items().map((i) => ({ ...i }));
}

/** Empties the cart. */
export function clearCart(): void {
  save([]);
}

/**
 * Adds a product (by SKU or id; with variants, `variant` by id, SKU or name). Answers false when
 * it isn't sold now or the variant is missing.
 */
export async function addToCart(
  product: string,
  options: { variant?: string; qty?: number } & Options = {},
): Promise<boolean> {
  const found = find(await products(options), product, options.variant);
  if (!found || !found.product.available) return false;
  const { variant } = found;
  if (found.product.variants?.length && (!variant || !variant.available)) return false;
  const qty = Math.max(1, Math.min(MAX_QTY, Math.trunc(options.qty ?? 1)));
  const list = items();
  const had = list.find((i) => i.productId === found.product.id && i.variantId === variant?.id);
  if (had) had.qty = Math.min(MAX_QTY, had.qty + qty);
  else
    list.push({ productId: found.product.id, ...(variant ? { variantId: variant.id } : {}), qty });
  save(list);
  return true;
}

/** Sets a line's quantity (0 removes it). */
export function setCartQty(productId: string, variantId: string | undefined, qty: number): void {
  const list = items()
    .map((i) =>
      i.productId === productId && i.variantId === variantId
        ? { ...i, qty: Math.max(0, Math.min(MAX_QTY, Math.trunc(qty))) }
        : i,
    )
    .filter((i) => i.qty > 0);
  save(list);
}

async function call<T>(options: Options, path: string, body?: unknown): Promise<T> {
  const doFetch = options.fetch ?? fetch.bind(globalThis);
  const res = await doFetch(`${apiOf(options)}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'omit',
  });
  const data: T = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = reasonOf(data);
    throw Object.assign(new Error(`cart: ${reason}`), { reason });
  }
  return data;
}

/** The `reason` a failed call carries (see `call`). */
const reasonOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'reason' in error ? String(error.reason) : 'error';

/** How the workspace sells: online payment, hand-over, delivery, pickup, coupons. */
export async function cartSetup(options: Options = {}): Promise<CartSetup> {
  return (await call<{ shop: CartSetup }>(options, '/shop/site')).shop;
}

/** What the cart costs now (the API's prices, the coupon and delivery). */
export async function cartQuote(
  input: { coupon?: string; fulfilment?: 'delivery' | 'pickup' } & Options = {},
): Promise<CartQuote> {
  const res = await call<{ quote: CartQuote }>(input, '/shop/site/quote', {
    lines: items(),
    coupon: input.coupon || undefined,
    fulfilment: input.fulfilment,
  });
  return res.quote;
}

/**
 * Places the order and goes where it leads: the seller's Stripe checkout (`pay: true`), the
 * hand-over link, or back here. The cart empties once the order is placed. Throws an error with
 * `reason` (a {@link CartProblem}) when the order can't be taken.
 */
export async function cartCheckout(
  input: CartCheckoutInput & Options & { navigate?: boolean } = {},
): Promise<CartOrder> {
  const res = await call<{ order: CartOrder }>(input, '/shop/site/checkout', {
    lines: items(),
    name: input.name ?? '',
    phone: input.phone ?? '',
    email: input.email ?? '',
    note: input.note ?? '',
    address: input.address ?? '',
    fulfilment: input.fulfilment,
    coupon: input.coupon ?? '',
    pay: input.pay === true,
    offerAccount: input.offerAccount,
    returnUrl: input.returnUrl ?? location.href.split('#')[0],
  });
  clearCart();
  if (input.navigate !== false && res.order.url) location.assign(res.order.url);
  return res.order;
}

// ── HTML ───────────────────────────────────────────────────────────────────────────────────────

const WORDS = {
  en: {
    empty: 'Your cart is empty.',
    less: 'One less',
    more: 'One more',
    subtotal: 'Subtotal',
    discount: 'Discount',
    delivery: 'Delivery',
    pickup: 'Pickup',
    total: 'Total',
    code: 'Discount code',
    apply: 'Apply',
    name: 'Your name',
    phone: 'Your phone',
    email: 'Your email (optional)',
    address: 'Delivery address',
    note: 'Note for the seller (optional)',
    pay: 'Pay now',
    order: {
      whatsapp: 'Order on WhatsApp',
      sms: 'Order by text',
      link: 'Continue to checkout',
      email: 'Send order by email',
    },
    secure: 'You pay the seller on Stripe’s secure checkout.',
    paid: (n: number) => `Thank you! Order #${n} is paid. The seller will be in touch.`,
    placed: (n: number) => `Thank you! Order #${n} is in.`,
    unpaid: 'Payment cancelled: nothing was charged.',
    problem: {
      empty: 'Add at least one product.',
      stock: 'Something in your cart just sold out. Check the quantities.',
      contact: 'Add your name and phone.',
      closed: 'This shop isn’t taking orders right now.',
      error: 'Your order didn’t go through. Try again.',
      coupon: 'This code can’t be used.',
      address: 'Add the delivery address.',
      fulfilment: 'Choose delivery or pickup.',
      payment: 'Online payment isn’t available right now. Try again.',
    },
  },
  es: {
    empty: 'Tu carrito está vacío.',
    less: 'Quitar uno',
    more: 'Agregar uno',
    subtotal: 'Subtotal',
    discount: 'Descuento',
    delivery: 'Envío',
    pickup: 'Recoger en tienda',
    total: 'Total',
    code: 'Código de descuento',
    apply: 'Aplicar',
    name: 'Tu nombre',
    phone: 'Tu teléfono',
    email: 'Tu correo (opcional)',
    address: 'Dirección de entrega',
    note: 'Nota para el vendedor (opcional)',
    pay: 'Pagar ahora',
    order: {
      whatsapp: 'Pedir por WhatsApp',
      sms: 'Pedir por mensaje de texto',
      link: 'Continuar al pago',
      email: 'Enviar pedido por correo',
    },
    secure: 'Le pagas al vendedor en el pago seguro de Stripe.',
    paid: (n: number) => `¡Gracias! El pedido #${n} está pagado. El vendedor te contactará.`,
    placed: (n: number) => `¡Gracias! Recibimos el pedido #${n}.`,
    unpaid: 'Pago cancelado: no se cobró nada.',
    problem: {
      empty: 'Agrega al menos un producto.',
      stock: 'Algo de tu carrito se acaba de agotar. Revisa las cantidades.',
      contact: 'Agrega tu nombre y teléfono.',
      closed: 'Esta tienda no está recibiendo pedidos ahora.',
      error: 'Tu pedido no se pudo enviar. Inténtalo de nuevo.',
      coupon: 'Este código no se puede usar.',
      address: 'Agrega la dirección de entrega.',
      fulfilment: 'Elige envío o recoger en tienda.',
      payment: 'El pago en línea no está disponible ahora. Inténtalo de nuevo.',
    },
  },
} as const;

const isProblem = (v: string): v is CartProblem => Object.hasOwn(WORDS.en.problem, v);

const STYLE =
  controlStyles('.zx-cart') +
  `
:where(.zx-cart ul){list-style:none;margin:0;padding:0}
:where(.zx-cart li,.zx-cart fieldset label,.zx-cart label:has([type=checkbox]),.zx-cart-q){display:flex;align-items:center;gap:.625rem}
:where(.zx-cart li){flex-wrap:wrap;justify-content:space-between;padding:.75rem 0;border-bottom:1px solid var(--zx-line)}
:where(.zx-cart li>span:first-child){flex:1 1 9rem;font-weight:600}
:where(.zx-cart-q button){min-width:2.75rem;padding:.25rem}
:where(.zx-cart fieldset){grid-template-columns:repeat(auto-fit,minmax(min(100%,8rem),1fr))}
:where(.zx-cart fieldset label){border:1px solid var(--zx-line);border-radius:.75rem;padding:.75rem;cursor:pointer}
:where(.zx-cart dl,.zx-cart-code){display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.5rem 1rem;margin:0;align-items:end}
:where(.zx-cart dl,.zx-cart-msg){font-variant-numeric:tabular-nums;background:var(--zx-tint);padding:1rem;border-radius:.875rem}
:where(.zx-cart dd){margin:0;text-align:right}
:where(.zx-cart dl :nth-last-child(-n+2)){font-weight:700}
:where(.zx-cart-msg:empty){display:none}`.replaceAll('\n', '');

/** The cart's lines with names and prices from the live feed. */
async function lines(options: Options): Promise<Omit<CartLine, 'available'>[]> {
  const list = await products(options);
  return items().map((i) => {
    const product = list.find((p) => p.id === i.productId);
    const variant = product?.variants?.find((v) => v.id === i.variantId);
    return {
      ...i,
      name: product?.name ?? '—',
      variant: variant?.name ?? null,
      priceText: variant?.priceText ?? product?.priceText ?? '',
    };
  });
}

/** Draws one `[data-zixip-cart]` and keeps it current. */
async function mount(root: HTMLElement, options: Options) {
  const lang = document.documentElement.lang.startsWith('es') ? 'es' : 'en';
  const w = WORDS[lang];
  const setup = await cartSetup(options).catch(() => null);
  const params = new URLSearchParams(location.search);
  const outcome = params.get('order');
  const number = Number(params.get('n') ?? '');
  let coupon = '';
  let fulfilment: 'delivery' | 'pickup' | undefined = setup?.delivery
    ? 'delivery'
    : setup?.pickup
      ? 'pickup'
      : undefined;
  let message =
    outcome === 'paid' && number
      ? w.paid(number)
      : outcome === 'placed' && number
        ? w.placed(number)
        : outcome === 'unpaid'
          ? w.unpaid
          : '';

  // Reuse the fields when changing quantities, delivery and discounts. No customer data
  // goes into cart storage and a slower, older quote can't replace a newer one.
  const fields = new Map<string, HTMLLabelElement>();
  let revision = 0;
  const draw = async () => {
    const current = ++revision;
    const cart = await lines(options);
    if (current !== revision) return;
    const box = el('div', { class: 'zx-cart' });
    if (message) box.append(el('p', { class: 'zx-cart-msg', role: 'status' }, message));
    if (!setup?.open) {
      box.append(el('p', { class: 'zx-cart-msg' }, w.problem.closed));
      return root.replaceChildren(box);
    }
    if (cart.length === 0) {
      fields.clear();
      box.append(el('p', {}, w.empty));
      return root.replaceChildren(box);
    }
    const list = el('ul');
    const amounts = cart.map((line) => {
      const li = el('li');
      const name = el('span', {}, line.variant ? `${line.name} (${line.variant})` : line.name);
      const q = el('span', { class: 'zx-cart-q' });
      const adjust = (by: number, label: string, icon: string) => {
        const button = el(
          'button',
          { type: 'button', 'aria-label': label + ': ' + name.textContent },
          icon,
        );
        button.addEventListener('click', () =>
          setCartQty(line.productId, line.variantId, line.qty + by),
        );
        return button;
      };
      q.append(adjust(-1, w.less, '−'), el('span', {}, String(line.qty)), adjust(1, w.more, '+'));
      const amount = el('span', {}, line.priceText);
      li.append(name, q, amount);
      list.append(li);
      return amount;
    });
    box.append(list);

    const form = el('form', { class: 'zx-cart-form' });
    if (setup.delivery && setup.pickup) {
      const set = el('fieldset');
      for (const [value, label] of [
        ['delivery', `${w.delivery} · ${setup.delivery.feeText}`],
        ['pickup', w.pickup],
      ] as const) {
        const l = el('label');
        const input = el('input', { type: 'radio', name: 'fulfilment', value });
        input.checked = fulfilment === value;
        input.addEventListener('change', () => {
          fulfilment = value;
          void draw();
        });
        l.append(input, el('span', {}, label));
        set.append(l);
      }
      form.append(set);
    }
    const note = fulfilment === 'delivery' ? setup.delivery?.note : setup.pickup?.note;
    if (note) form.append(el('p', {}, note));

    const totals = el('dl', { 'aria-live': 'polite' });
    form.append(totals);
    const problem = el('p', { class: 'zx-cart-msg', role: 'alert' });
    const show = (error: unknown) => {
      const reason = reasonOf(error);
      problem.textContent = isProblem(reason) ? w.problem[reason] : w.problem.error;
    };
    try {
      const quote = await cartQuote({
        ...options,
        coupon,
        fulfilment,
      });
      if (current !== revision) return;
      for (const line of quote.lines) {
        const i = cart.findIndex(
          (item) =>
            item.productId === line.productId && (item.variantId ?? null) === line.variantId,
        );
        if (amounts[i]) amounts[i].textContent = line.totalText;
      }
      const row = (label: string, value: string) =>
        totals.append(el('dt', {}, label), el('dd', {}, value));
      if (quote.discount.amount > 0 || quote.delivery.amount > 0)
        row(w.subtotal, quote.subtotal.text);
      if (quote.discount.amount > 0)
        row(`${w.discount} (${quote.coupon ?? ''})`, `−${quote.discount.text}`);
      if (quote.fulfilment === 'delivery') row(w.delivery, quote.delivery.text);
      row(w.total, quote.total.text);
    } catch (error) {
      if (current !== revision) return;
      if (coupon) coupon = '';
      show(error);
    }

    if (setup.coupons) {
      const l = el('label');
      const code = el('input', {
        name: 'coupon',
        autocomplete: 'off',
        maxlength: '32',
        value: coupon,
      });
      const apply = el('button', { type: 'button' }, w.apply);
      apply.addEventListener('click', () => {
        coupon = code.value.trim();
        void draw();
      });
      l.append(el('span', {}, w.code), code);
      const row = el('div', { class: 'zx-cart-code' });
      row.append(l, apply);
      form.append(row);
    }
    const field = (name: string, label: string, type = 'text', auto = name) => {
      const prior = fields.get(name);
      if (prior) return form.append(prior);
      const l = el('label');
      fields.set(name, l);
      const input =
        name === 'note'
          ? el('textarea', { name, rows: '2', maxlength: '500' })
          : el('input', { name, type, autocomplete: auto, maxlength: '200' });
      l.append(el('span', {}, label), input);
      form.append(l);
    };
    const handover = setup.pay !== 'only' ? setup.handover : null;
    if (handover) {
      field('name', w.name, 'text', 'name');
      field('phone', w.phone, 'tel', 'tel');
      if (fulfilment === 'delivery') field('address', w.address, 'text', 'street-address');
    }
    if (handover || setup.customerAccounts) field('email', w.email, 'email');
    if (setup.customerAccounts) {
      field('save', saveLabel(lang), 'checkbox', 'off');
      const optIn = form.querySelector<HTMLInputElement>('[type=checkbox]')!;
      form.addEventListener('change', () => {
        form.querySelector<HTMLInputElement>('[type=email]')!.required = optIn.checked;
      });
    }
    field('note', w.note);
    form.append(problem);
    const buttons: HTMLButtonElement[] = [];
    if (setup.pay) {
      buttons.push(el('button', { type: 'submit', value: 'online', class: 'zx-cart-pay' }, w.pay));
    }
    if (handover)
      buttons.push(el('button', { type: 'submit', value: 'handover' }, w.order[handover]));
    form.append(...buttons);
    if (setup.pay) form.append(el('small', {}, w.secure));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const { submitter } = event;
      const text = formText(form);
      const offerAccount = !!text('save');
      for (const b of buttons) b.disabled = true;
      try {
        const {
          accountUrl,
          number: orderNo,
          url,
          online,
        } = await cartCheckout({
          ...options,
          navigate: false,
          offerAccount,
          name: text('name'),
          phone: text('phone'),
          email: text('email'),
          address: text('address'),
          note: text('note'),
          fulfilment,
          coupon,
          pay:
            (submitter instanceof HTMLButtonElement && submitter.value === 'online') || !handover,
        });
        if (!url || !accountUrl || !offerAccount) {
          if (url) location.assign(url);
          return;
        }
        // The optional save link opens separately. Keep the payment or hand-off ready here.
        revision++;
        fields.clear();
        const next = el(
          'a',
          { href: url },
          online ? w.pay : lang === 'es' ? 'Continuar' : 'Continue',
        );
        const link = saveToAccount(accountUrl, lang);
        box.replaceChildren(
          el('strong', {}, (lang === 'es' ? 'Pedido #' : 'Order #') + orderNo),
          link,
          next,
        );
        root.replaceChildren(box);
        link.focus();
      } catch (error) {
        show(error);
        for (const b of buttons) b.disabled = false;
      }
    });
    box.append(form);
    const active = document.activeElement;
    const restore =
      active instanceof HTMLButtonElement && root.contains(active)
        ? [...box.querySelectorAll<HTMLButtonElement>('button[type=button]')].find(
            (b) => b.ariaLabel === active.ariaLabel && b.textContent === active.textContent,
          )
        : active instanceof HTMLInputElement && root.contains(active) && active.type === 'radio'
          ? form.querySelector<HTMLInputElement>('[type=radio]:checked')
          : null;
    root.replaceChildren(box);
    restore?.focus({ preventScroll: true });
    message = '';
  };
  document.addEventListener('zixip:cart', () => void draw());
  await draw();
}

/** Fills the `[data-zixip-variant]` selects with each product's variants. */
async function fillVariants(options: Options) {
  const list = await products(options);
  for (const select of document.querySelectorAll<HTMLSelectElement>('select[data-zixip-variant]')) {
    const key =
      select.closest('[data-zixip-product]')?.getAttribute('data-zixip-product') ??
      select.getAttribute('data-zixip-variant') ??
      '';
    const product = find(list, key)?.product;
    if (!product?.variants?.length || select.options.length > 0) continue;
    for (const v of product.variants) {
      const option = el(
        'option',
        { value: v.id },
        v.priceText ? `${v.name} · ${v.priceText}` : v.name,
      );
      option.disabled = !v.available;
      select.append(option);
    }
  }
}

/**
 * Sets up the page: `[data-zixip-add]` buttons, `[data-zixip-cart-count]`, `select[data-zixip-variant]`
 * and every `[data-zixip-cart]`. The core calls it by itself when the page has any of them.
 */
export async function attachCart(options: Options = {}): Promise<void> {
  if (typeof document === 'undefined') return;
  if (!document.getElementById('zx-cart-style')) {
    const style = el('style', { id: 'zx-cart-style' });
    style.textContent = STYLE;
    document.head.append(style);
  }
  save(items());
  document.addEventListener('click', (event) => {
    const target = event.target;
    const button = target instanceof Element ? target.closest('[data-zixip-add]') : null;
    if (!button) return;
    event.preventDefault();
    const select = button
      .closest('[data-zixip-product]')
      ?.querySelector<HTMLSelectElement>('select[data-zixip-variant]');
    void addToCart(button.getAttribute('data-zixip-add') ?? '', {
      ...options,
      variant: button.getAttribute('data-variant') || select?.value,
      qty: Number(button.getAttribute('data-qty') ?? '1') || 1,
    }).then((added) => button.setAttribute('data-zixip-added', String(added)));
  });
  await fillVariants(options);
  await Promise.all(
    [...document.querySelectorAll<HTMLElement>('[data-zixip-cart]')].map((root) =>
      mount(root, options),
    ),
  );
}

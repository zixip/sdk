/**
 * Appointment booking on a Zixip-hosted site (ADR-0021): the workspace's services, a week of open
 * times, the visitor's details, and the booking, with no key (the site's own origin is its
 * credential). Write the placeholder where the booking goes and attach it:
 *
 *   <div data-zixip-booking data-zixip-service="Haircut"></div>   <!-- service: optional, by name or id -->
 *   <script src="/_zixip/sdk.js"></script>
 *   <script>Zixip.attachBooking()</script>
 *
 * The core script loads this module (`/_zixip/sdk/booking.js`, registry.ts) only when the page has a
 * `[data-zixip-booking]` or calls `attachBooking`, so
 * sites without bookings never download it. It renders plain, accessible HTML with `zx-bk-*`
 * classes and a few defaults that take the site's own font and colors (`currentColor`,
 * `--zixip-accent` for the selected day and time, else the text color); style it like any HTML.
 * Events `zixip:booked` (detail: number, status, startsAt, manageUrl) and `zixip:error` fire on
 * the element. Only browser APIs; does nothing outside a browser.
 */
import { siteMeta } from './base.ts';
import { el } from './dom.ts';

export interface AttachBookingOptions {
  /** Where to render; default every `[data-zixip-booking]` on the page. */
  element?: HTMLElement;
  /** The page's language for the module's words; default the `<html lang>` (en or es). */
  locale?: 'en' | 'es';
  /** The API base, `https://app.zixip.com/api` (default: the site's `<meta name="zixip-api">`). */
  apiUrl?: string;
  fetch?: typeof fetch;
}

interface Setup {
  name: string;
  timeZone: string;
  horizonDays: number;
  confirms: boolean;
  open: boolean;
  services: {
    id: string;
    name: string;
    description: string;
    minutes: number;
    price: string;
    staff: string[];
  }[];
  staff: { id: string; name: string }[];
}

const WORDS = {
  en: {
    service: 'Service',
    staff: 'With',
    anyone: 'Anyone available',
    when: 'Day and time',
    wait: 'Looking for times…',
    pickService: 'Pick a service to see open times.',
    none: 'No times this day.',
    earlier: 'Earlier',
    later: 'Later',
    name: 'Your name',
    email: 'Your email',
    phone: 'Your phone (optional)',
    note: 'Anything they should know (optional)',
    book: 'Book',
    zone: (z: string) => `Times are in ${z}.`,
    booked: 'You’re booked. We sent the details to your email.',
    requested: 'Request sent. You’ll get an email when it’s confirmed.',
    manage: 'Change or cancel',
    closed: 'Online booking isn’t available right now.',
    taken: 'That time was just taken. Pick another.',
    error: 'Your booking didn’t go through. Try again.',
    pick: 'Pick a time.',
  },
  es: {
    service: 'Servicio',
    staff: 'Con',
    anyone: 'Quien esté disponible',
    when: 'Día y hora',
    wait: 'Buscando horarios…',
    pickService: 'Elige un servicio para ver los horarios.',
    none: 'No hay horarios este día.',
    earlier: 'Antes',
    later: 'Después',
    name: 'Tu nombre',
    email: 'Tu correo',
    phone: 'Tu teléfono (opcional)',
    note: 'Algo que deban saber (opcional)',
    book: 'Reservar',
    zone: (z: string) => `Horas en ${z}.`,
    booked: 'Listo, reservaste. Te enviamos los detalles por correo.',
    requested: 'Solicitud enviada. Te escribiremos cuando esté confirmada.',
    manage: 'Cambiar o cancelar',
    closed: 'Las reservas en línea no están disponibles por ahora.',
    taken: 'Ese horario se acaba de ocupar. Elige otro.',
    error: 'Tu reserva no se pudo hacer. Inténtalo de nuevo.',
    pick: 'Elige un horario.',
  },
} as const;

const STYLE = `:where(.zx-bk){display:grid;gap:1rem;font:inherit;color:inherit}:where(.zx-bk fieldset){display:grid;gap:.5rem;margin:0;padding:0;border:0;min-width:0}:where(.zx-bk legend,.zx-bk label>span:first-child){font-weight:600}:where(.zx-bk label){display:grid;gap:.25rem}:where(.zx-bk .zx-bk-sv){display:flex;align-items:flex-start;gap:.5rem;padding:.625rem .75rem;border:1px solid color-mix(in srgb,currentColor 30%,transparent);border-radius:.75rem;cursor:pointer}:where(.zx-bk input,.zx-bk select,.zx-bk textarea){font:inherit;padding:.5rem .625rem;border:1px solid color-mix(in srgb,currentColor 40%,transparent);border-radius:.5rem;background:transparent;color:inherit}:where(.zx-bk-days){display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.25rem}:where(.zx-bk-times){display:grid;grid-template-columns:repeat(auto-fill,minmax(5.5rem,1fr));gap:.5rem}:where(.zx-bk button){font:inherit;min-height:2.75rem;padding:.25rem .5rem;border:1px solid color-mix(in srgb,currentColor 30%,transparent);border-radius:.625rem;background:transparent;color:inherit;cursor:pointer}:where(.zx-bk button[aria-pressed=true]){background:var(--zixip-accent,currentColor);border-color:var(--zixip-accent,currentColor)}:where(.zx-bk button[aria-pressed=true]>*){filter:invert(1)}:where(.zx-bk button:disabled){opacity:.4;cursor:default}:where(.zx-bk-nav){display:flex;justify-content:space-between}:where(.zx-bk-submit){font-weight:600}:where(.zx-bk-msg){font-weight:600}`;

const zoneName = (tz: string) => (tz.split('/').at(-1) ?? tz).replaceAll('_', ' ');

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function today(timeZone: string): string {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const n = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${n('year')}-${n('month')}-${n('day')}`;
}

/** Renders and runs one booking widget in `root`. */
async function mount(root: HTMLElement, options: AttachBookingOptions, api: string) {
  const doFetch = options.fetch ?? fetch.bind(globalThis);
  const lang =
    (options.locale ?? document.documentElement.lang ?? 'en').slice(0, 2) === 'es' ? 'es' : 'en';
  const w = WORDS[lang];
  const fire = (type: string, detail: unknown) =>
    root.dispatchEvent(new CustomEvent(type, { detail, bubbles: true }));
  const res = await doFetch(`${api}/book/site`, { credentials: 'omit' }).catch(() => null);
  const setup = res?.ok ? ((await res.json()) as Setup) : null;
  root.textContent = '';
  if (!setup || !setup.open || setup.services.length === 0) {
    root.append(el('p', { class: 'zx-bk-msg' }, w.closed));
    fire('zixip:error', { reason: 'closed' });
    return;
  }
  const wanted = root.getAttribute('data-zixip-service')?.trim().toLowerCase();
  const offered = wanted
    ? setup.services.filter((s) => s.id === wanted || s.name.toLowerCase() === wanted)
    : setup.services;
  const services = offered.length > 0 ? offered : setup.services;
  const form = el('form', { class: 'zx-bk', novalidate: '' });
  const id = `zxbk${Math.random().toString(36).slice(2, 8)}`;

  const svc = el('fieldset');
  svc.append(el('legend', {}, w.service));
  for (const s of services) {
    const label = el('label', { class: 'zx-bk-sv' });
    const input = el('input', { type: 'radio', name: 'service', value: s.id, required: '' });
    if (services.length === 1) input.checked = true;
    const text = el('span');
    text.append(
      el('strong', {}, s.name),
      el('small', {}, ` · ${s.minutes} min${s.price ? ` · ${s.price}` : ''}`),
    );
    if (s.description) text.append(el('br'), el('small', {}, s.description));
    label.append(input, text);
    svc.append(label);
  }
  form.append(svc);

  let staffSelect: HTMLSelectElement | null = null;
  if (setup.staff.length > 1) {
    const label = el('label');
    staffSelect = el('select', { name: 'staff' });
    staffSelect.append(el('option', { value: '' }, w.anyone));
    for (const p of setup.staff) staffSelect.append(el('option', { value: p.id }, p.name));
    label.append(el('span', {}, w.staff), staffSelect);
    form.append(label);
  }

  const when = el('fieldset');
  when.append(el('legend', {}, w.when));
  const nav = el('div', { class: 'zx-bk-nav' });
  // Disabled until a service is picked and its week is shown.
  const prev = el('button', { type: 'button', disabled: '' }, w.earlier);
  const next = el('button', { type: 'button', disabled: '' }, w.later);
  nav.append(prev, next);
  const days = el('div', { class: 'zx-bk-days', role: 'group' });
  const times = el('div', { class: 'zx-bk-times', role: 'group', 'aria-live': 'polite' });
  when.append(nav, days, times, el('small', {}, w.zone(zoneName(setup.timeZone))));
  form.append(when);

  const field = (name: string, label: string, type = 'text', required = false) => {
    const wrap = el('label', { for: `${id}-${name}` });
    const input =
      name === 'note'
        ? el('textarea', { id: `${id}-${name}`, name, rows: '2', maxlength: '1000' })
        : el('input', {
            id: `${id}-${name}`,
            name,
            type,
            maxlength: name === 'email' ? '254' : '120',
          });
    if (required) input.setAttribute('required', '');
    wrap.append(el('span', {}, label), input);
    form.append(wrap);
    return input;
  };
  field('name', w.name, 'text', true).setAttribute('autocomplete', 'name');
  field('email', w.email, 'email', true).setAttribute('autocomplete', 'email');
  field('phone', w.phone, 'tel').setAttribute('autocomplete', 'tel');
  field('note', w.note);
  const honeypot = el('input', {
    name: '_hp',
    tabindex: '-1',
    autocomplete: 'off',
    'aria-hidden': 'true',
    style: 'position:absolute;left:-9999px;width:1px;height:1px',
  });
  form.append(honeypot);
  const submit = el('button', { type: 'submit', class: 'zx-bk-submit' }, w.book);
  const msg = el('p', { class: 'zx-bk-msg', role: 'status' });
  form.append(submit, msg);
  root.append(form);

  const first = today(setup.timeZone);
  const last = addDays(first, setup.horizonDays - 1);
  let from = first;
  let start = '';
  let seq = 0;
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions, timeZone: string) =>
    new Intl.DateTimeFormat(lang, { ...o, timeZone }).format(d);
  const chosen = () =>
    (form.querySelector('input[name="service"]:checked') as HTMLInputElement | null)?.value ?? '';

  function showDay(day: { slots: string[] }, button: HTMLButtonElement) {
    for (const b of days.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b === button));
    times.textContent = '';
    start = '';
    if (day.slots.length === 0) {
      times.textContent = w.none;
      return;
    }
    for (const s of day.slots) {
      const b = el('button', { type: 'button', 'aria-pressed': 'false' });
      b.append(
        el('span', {}, fmt(new Date(s), { hour: 'numeric', minute: '2-digit' }, setup!.timeZone)),
      );
      b.addEventListener('click', () => {
        for (const x of times.querySelectorAll('button'))
          x.setAttribute('aria-pressed', String(x === b));
        start = s;
      });
      times.append(b);
    }
  }

  async function load() {
    const service = chosen();
    if (!service) {
      times.textContent = w.pickService;
      return;
    }
    const n = ++seq;
    days.textContent = '';
    times.textContent = w.wait;
    start = '';
    prev.disabled = from <= first;
    next.disabled = addDays(from, 7) > last;
    const staff = staffSelect?.value ? `&staff=${encodeURIComponent(staffSelect.value)}` : '';
    const r = await doFetch(
      `${api}/book/site/slots?service=${encodeURIComponent(service)}&from=${from}&days=7${staff}`,
      { credentials: 'omit' },
    ).catch(() => null);
    if (n !== seq) return;
    if (!r?.ok) {
      times.textContent = w.error;
      return;
    }
    const answer = (await r.json()) as { days: { date: string; slots: string[] }[] };
    let shown = false;
    for (const d of answer.days) {
      const noon = new Date(`${d.date}T12:00:00Z`);
      const b = el('button', {
        type: 'button',
        'aria-pressed': 'false',
        'aria-label': fmt(noon, { weekday: 'long', day: 'numeric', month: 'long' }, 'UTC'),
      });
      b.append(
        el('span', {}, fmt(noon, { weekday: 'short' }, 'UTC')),
        el('br'),
        el('strong', {}, fmt(noon, { day: 'numeric' }, 'UTC')),
      );
      if (d.slots.length === 0) b.disabled = true;
      b.addEventListener('click', () => showDay(d, b));
      days.append(b);
      if (!shown && d.slots.length > 0) {
        showDay(d, b);
        shown = true;
      }
    }
    if (!shown) times.textContent = w.none;
  }

  form.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | null;
    if (t?.name === 'service' || t?.name === 'staff') {
      from = first;
      void load();
    }
  });
  prev.addEventListener('click', () => {
    from = addDays(from, -7) < first ? first : addDays(from, -7);
    void load();
  });
  next.addEventListener('click', () => {
    from = addDays(from, 7);
    void load();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    if (!start) {
      msg.textContent = w.pick;
      return;
    }
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const text = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v : '';
    };
    submit.disabled = true;
    const r = await doFetch(`${api}/book/site`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        serviceId: chosen(),
        ...(staffSelect?.value ? { staffId: staffSelect.value } : {}),
        start,
        name: text('name'),
        email: text('email'),
        phone: text('phone'),
        note: text('note'),
        _hp: text('_hp'),
      }),
    }).catch(() => null);
    submit.disabled = false;
    const body = (await r?.json().catch(() => null)) as {
      booking?: { number: number; status: string; startsAt: string; manageUrl: string };
      reason?: string;
    } | null;
    if (r?.ok && body?.booking) {
      root.textContent = '';
      const done = el(
        'p',
        { class: 'zx-bk-msg', role: 'status' },
        body.booking.status === 'pending' ? w.requested : w.booked,
      );
      const link = el('a', { href: body.booking.manageUrl }, w.manage);
      root.append(done, link);
      fire('zixip:booked', body.booking);
      return;
    }
    const reason = body?.reason ?? 'error';
    msg.textContent = reason === 'taken' ? w.taken : reason === 'closed' ? w.closed : w.error;
    fire('zixip:error', { reason });
    if (reason === 'taken') void load();
  });
  void load();
}

/**
 * Renders the booking widget into every `[data-zixip-booking]` (or `options.element`). Resolves
 * once each one is showing its services (or says booking isn't available).
 * @example Zixip.attachBooking();
 */
export async function attachBooking(options: AttachBookingOptions = {}): Promise<void> {
  if (typeof document === 'undefined') return;
  const api = (options.apiUrl ?? siteMeta()?.apiUrl)?.replace(/\/+$/, '');
  if (!api) throw new Error('attachBooking runs on a Zixip-hosted site (or pass apiUrl)');
  if (!document.getElementById('zx-bk-style')) {
    const style = el('style', { id: 'zx-bk-style' }, STYLE);
    document.head.append(style);
  }
  const roots = options.element
    ? [options.element]
    : [...document.querySelectorAll<HTMLElement>('[data-zixip-booking]')];
  await Promise.all(roots.map((root) => mount(root, options, api)));
}

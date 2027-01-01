/**
 * Appointment booking on a Zixip-hosted site (ADR-0021): the workspace's services, a week of open
 * times, the visitor's details, and the booking, with no key (the site's own origin is its
 * credential). Write the placeholder where the booking goes and attach it:
 *
 *   <div data-zixip-booking data-zixip-service="Haircut"></div>   <!-- service: optional, by name or id -->
 *   <script src="/_zixip/sdk/core.js"></script>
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
import { controlStyles, el, formText, saveToAccount } from './dom.ts';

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
  /** The robot check's page, to frame; null when it's off. */
  check?: string | null;
}

const WORDS = {
  en: {
    service: 'Choose a service',
    details: 'Your details',
    days: 'Days',
    times: 'Times',
    staff: 'With',
    anyone: 'Anyone available',
    when: 'Day and time',
    wait: 'Looking for times…',
    pickService: 'Pick a service to see open times.',
    none: 'No open times this week.',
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
    robot: 'Security check',
    check: 'Wait for the security check, then book again.',
  },
  es: {
    service: 'Elige un servicio',
    details: 'Tus datos',
    days: 'Días',
    times: 'Horarios',
    staff: 'Con',
    anyone: 'Quien esté disponible',
    when: 'Día y hora',
    wait: 'Buscando horarios…',
    pickService: 'Elige un servicio para ver los horarios.',
    none: 'No hay horarios disponibles esta semana.',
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
    robot: 'Comprobación de seguridad',
    check: 'Espera la comprobación de seguridad y vuelve a reservar.',
  },
} as const;

const STYLE =
  controlStyles('.zx-bk') +
  `
:where(.zx-bk-sv){display:flex;align-items:center;padding:.875rem;gap:.75rem;border-radius:.875rem;border:1px solid var(--zx-line);cursor:pointer}
:where(.zx-bk-sv:has(:checked)){border-color:var(--zx-accent);box-shadow:inset 0 0 0 1px var(--zx-accent)}
:where(.zx-bk-nav){display:flex;align-items:center;justify-content:space-between;text-align:center;gap:.5rem}
:where(.zx-bk-nav button){width:2.75rem;font-size:1.375rem;padding:0}
:where(.zx-bk-days){display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.1875rem}
:where(.zx-bk-days button){font-size:.75rem;padding:.375rem 0;min-height:3.75rem}
:where(.zx-bk-days strong){font-size:1.0625rem}
:where(.zx-bk-times:has(button)){display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,6rem),1fr));gap:.5rem}
:where(.zx-bk-times button){padding:.375rem .125rem}
:where(.zx-bk iframe){justify-self:center}
:where(.zx-bk-msg){font-weight:600;border-radius:.875rem;background:color-mix(in srgb,currentColor 7%,transparent);padding:1rem}
:where(.zx-bk-msg:empty,.zx-bk-days:empty){display:none}`.replaceAll('\n', '');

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
  const setup: Setup | null = res?.ok ? await res.json().catch(() => null) : null;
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
      el('br'),
      el('small', {}, `${s.minutes} min${s.price ? ` · ${s.price}` : ''}`),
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
  const prev = el('button', { type: 'button', 'aria-label': w.earlier, disabled: '' }, '‹');
  const next = el('button', { type: 'button', 'aria-label': w.later, disabled: '' }, '›');
  const month = el('strong', { 'aria-live': 'polite' });
  nav.append(prev, month, next);
  const days = el('div', { class: 'zx-bk-days', role: 'group', 'aria-label': w.days });
  const times = el('div', {
    class: 'zx-bk-times',
    role: 'group',
    'aria-label': w.times,
    'aria-live': 'polite',
  });
  when.append(nav, days, times, el('small', {}, w.zone(zoneName(setup.timeZone))));
  form.append(when);
  const details = el('fieldset', { hidden: '' });
  const summary = el('strong', { role: 'status' });
  details.append(el('legend', {}, w.details), summary);
  form.append(details);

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
    details.append(wrap);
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

  // The robot check runs in a page of ours: Turnstile only works on hostnames it knows, and this
  // site may be on any domain. It posts the token here; each one is good for a single try.
  let token = '';
  let recheck: (() => void) | undefined;
  if (setup.check) {
    const url = new URL(setup.check);
    url.searchParams.set('lang', lang);
    const frame = el('iframe', {
      title: w.robot,
      style: 'border:0;max-width:100%;color-scheme:normal',
    });
    window.addEventListener('message', (e: MessageEvent<unknown>) => {
      if (e.source !== frame.contentWindow || e.origin !== url.origin) return;
      const data = e.data;
      if (typeof data !== 'object' || data === null || !('type' in data) || !('token' in data))
        return;
      if (data.type === 'zixip:check') token = typeof data.token === 'string' ? data.token : '';
    });
    recheck = () => {
      token = '';
      frame.src = url.href;
    };
    // Size to the actual embed (it can sit in a narrow column on desktop). A change of
    // size starts a new check. Don't start one before the customer has picked a time.
    let compact: boolean | undefined;
    const fit = (width: number) => {
      if (!width || compact === width < 300) return;
      compact = width < 300;
      url.searchParams.set('size', compact ? 'compact' : 'normal');
      frame.width = compact ? '150' : '300';
      frame.height = compact ? '140' : '65';
      recheck?.();
    };
    details.append(frame);
    if (typeof ResizeObserver === 'undefined') fit(root.clientWidth || 300);
    else new ResizeObserver(([entry]) => fit(entry!.contentRect.width)).observe(details);
  }
  const submit = el('button', { type: 'submit', class: 'zx-bk-submit' }, w.book);
  const msg = el('p', { class: 'zx-bk-msg', role: 'status' });
  details.append(submit);
  form.append(msg);
  root.append(form);

  const first = today(setup.timeZone);
  const last = addDays(first, setup.horizonDays - 1);
  let from = first;
  let start = '';
  let seq = 0;
  // The picker stays in one locale and business time zone for its lifetime.
  const format = (fields: Intl.DateTimeFormatOptions, timeZone = 'UTC') =>
    new Intl.DateTimeFormat(lang, { ...fields, timeZone });
  const time = format({ hour: 'numeric', minute: '2-digit' }, setup.timeZone);
  const summaryTime = format(
    { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
    setup.timeZone,
  );
  const dayName = format({ weekday: 'short' });
  const dayNumber = format({ day: 'numeric' });
  const fullDay = format({ weekday: 'long', day: 'numeric', month: 'long' });
  const monthName = format({ month: 'short' });
  const monthYear = format({ month: 'short', year: 'numeric' });
  const chosen = () =>
    (form.querySelector('input[name="service"]:checked') as HTMLInputElement | null)?.value ?? '';

  function showDay(day: { slots: string[] }, button: HTMLButtonElement) {
    if (button.getAttribute('aria-pressed') === 'true') return;
    details.hidden = true;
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
      b.append(el('span', {}, time.format(new Date(s))));
      b.addEventListener('click', () => {
        for (const x of times.querySelectorAll('button'))
          x.setAttribute('aria-pressed', String(x === b));
        start = s;
        summary.textContent = summaryTime.format(new Date(s));
        details.hidden = false;
      });
      times.append(b);
    }
  }

  async function load() {
    const service = chosen();
    nav.hidden = !service;
    details.hidden = true;
    if (!service) {
      times.textContent = w.pickService;
      return;
    }
    const ids = services.find((s) => s.id === service)?.staff;
    if (staffSelect) {
      if (ids?.length && !ids.includes(staffSelect.value)) staffSelect.value = '';
      for (const p of staffSelect.options)
        p.disabled = p.hidden = !!p.value && !!ids?.length && !ids.includes(p.value);
    }
    const n = ++seq;
    days.textContent = '';
    times.textContent = w.wait;
    start = '';
    const until = addDays(from, 6);
    const end = until > last ? last : until;
    month.textContent =
      (from.slice(0, 7) !== end.slice(0, 7) ? monthName.format(new Date(from)) + ' – ' : '') +
      monthYear.format(new Date(end));
    prev.disabled = from <= first;
    next.disabled = addDays(from, 7) > last;
    const staff = staffSelect?.value ? `&staff=${encodeURIComponent(staffSelect.value)}` : '';
    const r = await doFetch(
      `${api}/book/site/slots?service=${encodeURIComponent(service)}&from=${from}&days=7${staff}`,
      { credentials: 'omit' },
    ).catch(() => null);
    const answer: { days: { date: string; slots: string[] }[] } | null = r?.ok
      ? await r.json().catch(() => null)
      : null;
    if (n !== seq) return;
    if (!answer) {
      times.textContent = w.error;
      return;
    }
    let shown = false;
    for (const d of answer.days) {
      if (d.date > last) continue;
      const noon = new Date(`${d.date}T12:00:00Z`);
      const b = el('button', {
        type: 'button',
        'aria-pressed': 'false',
        'aria-label': fullDay.format(noon),
      });
      b.append(
        el('span', {}, dayName.format(noon)),
        el('br'),
        el('strong', {}, dayNumber.format(noon)),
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
    const t = e.target;
    if (!t || !('name' in t)) return;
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
    if (setup.check && !token) {
      msg.textContent = w.check;
      return;
    }
    const text = formText(form);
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
        ...(token ? { 'cf-turnstile-response': token } : {}),
      }),
    }).catch(() => null);
    submit.disabled = false;
    const body:
      | {
          booking?: {
            number: number;
            status: string;
            startsAt: string;
            manageUrl: string;
            accountUrl?: string;
          };
          reason?: string;
        }
      | null
      | undefined = await r?.json().catch(() => null);
    if (r?.ok && body?.booking) {
      root.textContent = '';
      const done = el(
        'p',
        { class: 'zx-bk-msg', role: 'status' },
        body.booking.status === 'pending' ? w.requested : w.booked,
      );
      const link = el('a', { href: body.booking.manageUrl }, w.manage);
      done.append(el('br'), el('span', {}, `#${body.booking.number} · ${summary.textContent}`));
      root.append(done, link);
      const { accountUrl, ...booking } = body.booking;
      if (accountUrl) root.append(saveToAccount(accountUrl, lang));
      fire('zixip:booked', booking);
      return;
    }
    recheck?.();
    const reason = body?.reason ?? 'error';
    msg.textContent =
      reason === 'taken'
        ? w.taken
        : reason === 'closed'
          ? w.closed
          : reason === 'check'
            ? w.check
            : w.error;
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

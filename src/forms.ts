/**
 * Wires plain HTML forms on any website to the CRM, with a publishable key:
 *
 *   <form data-zixip-form data-zixip-tags="landing">
 *     <input name="name"> <input name="email" type="email" required>
 *     <textarea name="message"></textarea> <button>Send</button>
 *   </form>
 *   <script src="/_zixip/sdk.js"></script>   (a Zixip-hosted site; elsewhere https://app.zixip.com/api/sdk.js)
 *   <script>Zixip.attachForms({ publishableKey: 'zx_pub_…' })</script>
 *
 * On a Zixip-hosted site no key is needed: `Zixip.attachForms()` reads the page's
 * `<meta name="zixip-api">` and the site's own origin is its credential.
 *
 * Fields named `name`, `email`, `phone`, `company` and `message` fill the contact, and so do
 * `job_title`, `website`, `address`, `city`, `region`, `postal_code`, `country`, `birthday`
 * (YYYY-MM-DD, what a date input sends), `language` and a social network's name (`instagram`,
 * `linkedin`, `facebook`, `x`, `tiktok`, `youtube`, `telegram`); `tags` (comma separated) adds tags; a checked `consent` box sends its label as the consent text; a checked
 * `newsletter` box subscribes them to the workspace's newsletters (its label is what they agreed to); anything else
 * goes to the timeline as an answer, labelled by its `<label>` (or name). `<input type="file">`
 * sends its file (kept privately; up to 3 per form), and `<input name="signature"
 * data-zixip-signature>` is a signature: typed, or drawn on the pad the `signature` module adds
 * (ADR-0023). A hidden honeypot is
 * added for bots. On success the form resets and shows `data-zixip-success` (or a default line);
 * on failure it shows `data-zixip-error`. Events `zixip:success` / `zixip:error` fire on the form.
 * Only browser APIs; does nothing outside a browser. ESM: `import { attachForms } from
 * '@zixip/sdk/forms'` (its own entry, so server code never needs the DOM types); the `<script>`
 * build has it as `Zixip.attachForms`.
 */
import { type ZixipOptions, siteMeta } from './base.ts';
import { httpClientFor } from './http.ts';
import type { Zixip } from './client.ts';
import { ZixipError } from './errors.ts';
import { type CaptureInput, type CaptureResult, Leads } from './resources/leads.ts';

export interface AttachFormOptions {
  /**
   * A publishable key (`zx_pub_…`). Or pass `client`. Neither on a Zixip-hosted site: the page's
   * meta tags configure the client ({@link Zixip.forSite}).
   */
  publishableKey?: string;
  /** A client to send with (its key must have `lead:capture`): only `leads.capture` is used. */
  client?: Pick<Zixip, 'leads'>;
  /** Other client options (`baseUrl`, `brand`, …) when `publishableKey` or the site is used. */
  clientOptions?: Omit<ZixipOptions, 'apiKey'>;
  /** The form's name on the timeline. Default: `data-zixip-name`, else the page title. */
  form?: string;
  /** Tags for every lead from this form (merged with `data-zixip-tags`). */
  tags?: string[];
  /** Book a follow-up for new people. Default true. */
  followUp?: boolean;
  /** Called after a lead is saved. Return false to keep the form as it is. */
  onSuccess?: (result: CaptureResult, form: HTMLFormElement) => void | false;
  onError?: (error: unknown, form: HTMLFormElement) => void;
}

const CONTACT_FIELDS: ReadonlySet<string> = new Set([
  'name',
  'email',
  'phone',
  'company',
  'message',
]);
const isContactField = (name: string): name is 'name' | 'email' | 'phone' | 'company' | 'message' =>
  CONTACT_FIELDS.has(name);
/** Field names that fill the contact's profile → the profile field. */
const PROFILE_FIELDS: Readonly<Record<string, string>> = {
  job_title: 'jobTitle',
  website: 'website',
  address: 'addressLine',
  city: 'city',
  region: 'region',
  postal_code: 'postalCode',
  country: 'country',
  birthday: 'birthday',
  language: 'language',
  about: 'about',
};
const SOCIAL_FIELDS: ReadonlySet<string> = new Set([
  'instagram',
  'linkedin',
  'facebook',
  'x',
  'tiktok',
  'youtube',
  'telegram',
]);
const HONEYPOT = '_hp';

function labelOf(form: HTMLFormElement, field: Element, name: string): string {
  const id = field.getAttribute('id');
  const label =
    (id ? form.querySelector(`label[for="${CSS.escape(id)}"]`) : null) ?? field.closest('label');
  // A label wrapping its control: its own words only, not a select's options or a textarea's text.
  const copy = label?.cloneNode(true);
  if (copy instanceof Element) {
    for (const control of copy.querySelectorAll('input, select, textarea, button'))
      control.remove();
  }
  const text = copy?.textContent?.replaceAll(/\s+/g, ' ').trim();
  return (text || field.getAttribute('aria-label') || name).slice(0, 80);
}

/** What a form holds, as a capture. */
export function readForm(form: HTMLFormElement, options: AttachFormOptions = {}): CaptureInput {
  const data = new FormData(form);
  const input: CaptureInput = {};
  const fields: Record<string, string> = {};
  const profile: Record<string, unknown> = {};
  const socials: Record<string, string> = {};
  const typedTags = data.get('tags');
  const tags = [
    ...(options.tags ?? []),
    ...(form.dataset.zixipTags ?? '').split(','),
    ...(typeof typedTags === 'string' ? typedTags : '').split(','),
  ]
    .map((t) => t.trim())
    .filter(Boolean);
  const signatures = [...form.querySelectorAll<HTMLInputElement>('input[data-zixip-signature]')];
  const signatureNames = new Set(signatures.map((s) => s.name));
  for (const [name, value] of data) {
    if (typeof value !== 'string' || name === 'tags' || name === 'consent' || name === 'newsletter')
      continue;
    if (signatureNames.has(name)) continue;
    if (name === HONEYPOT) {
      input[HONEYPOT] = value;
      continue;
    }
    if (isContactField(name)) {
      input[name] = value.trim();
      continue;
    }
    const profileField = PROFILE_FIELDS[name];
    if (profileField || SOCIAL_FIELDS.has(name)) {
      if (!value.trim()) continue;
      if (profileField) profile[profileField] = value.trim();
      else socials[name] = value.trim();
      continue;
    }
    const field = form.elements.namedItem(name);
    const element = field instanceof Element ? field : null;
    if (!value.trim() || Object.keys(fields).length >= 30) continue;
    const label = element ? labelOf(form, element, name) : name.slice(0, 80);
    fields[label] = fields[label] ? `${fields[label]}, ${value}` : value.slice(0, 2000);
  }
  const consent = form.elements.namedItem('consent');
  if (consent instanceof HTMLInputElement && consent.checked) {
    input.consentText = labelOf(form, consent, 'consent').slice(0, 1000);
  }
  const signed = signatures.flatMap((el) => {
    const typed = el.value.trim();
    const strokes = el.dataset.zixipStrokes ?? '';
    if (el.disabled || (!typed && !strokes)) return [];
    const agreement =
      el.dataset.zixipAgreement ?? form.querySelector('[data-zixip-agreement]')?.textContent ?? '';
    return [
      {
        label: labelOf(form, el, el.name || 'signature'),
        name: typed.slice(0, 120),
        strokes,
        agreement: agreement.replaceAll(/\s+/g, ' ').trim().slice(0, 4000),
      },
    ];
  });
  if (signed.length > 0) input.signatures = signed.slice(0, 2);
  const files = [...form.querySelectorAll<HTMLInputElement>('input[type=file]')].flatMap((el) => {
    const file = el.files?.[0];
    return file && !el.disabled ? [{ label: labelOf(form, el, el.name || 'file'), file }] : [];
  });
  if (files.length > 0) input.files = files.slice(0, 3);
  const newsletter = form.elements.namedItem('newsletter');
  if (newsletter instanceof HTMLInputElement && newsletter.checked) {
    input.newsletter = labelOf(form, newsletter, 'newsletter').slice(0, 1000);
  }
  if (tags.length > 0) input.tags = [...new Set(tags)].slice(0, 5);
  if (Object.keys(fields).length > 0) input.fields = fields;
  if (Object.keys(socials).length > 0) profile.socials = socials;
  if (Object.keys(profile).length > 0) input.profile = profile as CaptureInput['profile'];
  input.form = (options.form ?? form.dataset.zixipName ?? document.title).slice(0, 80);
  if (location.protocol === 'https:' || location.protocol === 'http:') {
    input.pageUrl = location.href.split('#')[0]!.slice(0, 500);
  }
  if (options.followUp !== undefined) input.followUp = options.followUp;
  return input;
}

/** The default lines, in the page's language (`<html lang>`, or the form's own `lang`). */
const LINES = {
  en: {
    success: 'Thanks! We’ll be in touch soon.',
    error: 'That didn’t go through. Please try again.',
  },
  es: {
    success: '¡Gracias! Te contactaremos pronto.',
    error: 'No se pudo enviar. Inténtalo de nuevo.',
  },
  pt: {
    success: 'Obrigado! Entraremos em contato em breve.',
    error: 'Não foi possível enviar. Tente novamente.',
  },
} as const;

function defaultLine(form: HTMLFormElement, kind: 'success' | 'error'): string {
  const lang = (form.closest('[lang]')?.getAttribute('lang') ?? '').slice(0, 2).toLowerCase();
  return (LINES[lang as keyof typeof LINES] ?? LINES.en)[kind];
}

function status(form: HTMLFormElement, text: string, error: boolean) {
  let line = form.querySelector<HTMLElement>('[data-zixip-status]');
  if (!line) {
    line = document.createElement('p');
    line.dataset.zixipStatus = '';
    line.setAttribute('role', error ? 'alert' : 'status');
    form.append(line);
  }
  line.textContent = text;
}

function addHoneypot(form: HTMLFormElement) {
  if (form.elements.namedItem(HONEYPOT)) return;
  const trap = document.createElement('input');
  trap.type = 'text';
  trap.name = HONEYPOT;
  trap.tabIndex = -1;
  trap.autocomplete = 'off';
  trap.setAttribute('aria-hidden', 'true');
  trap.style.cssText = 'position:absolute;left:-10000px;width:1px;height:1px;opacity:0';
  form.append(trap);
}

/** Capturing a lead needs no workspace id (the key or the site says which). */
const noOrg = () =>
  Promise.reject(new ZixipError({ code: 'missing_org_id', message: 'Forms only capture leads' }));

/**
 * The given client, or one made for the publishable key or the hosted site. The forms module only
 * needs `leads.capture`, so it builds that alone and never loads the rest of the API client.
 */
function clientFor(options: AttachFormOptions): Pick<Zixip, 'leads'> {
  if (options.client) return options.client;
  const meta = options.publishableKey ? null : siteMeta();
  if (!options.publishableKey && !meta) {
    throw new TypeError(
      'attachForm needs a publishableKey or a client (none is needed on a Zixip-hosted site)',
    );
  }
  const http = httpClientFor({
    ...options.clientOptions,
    maxRetries: 1,
    ...(options.publishableKey ? { apiKey: options.publishableKey } : { baseUrl: meta!.apiUrl }),
  });
  return { leads: new Leads({ http, orgId: noOrg }) };
}

/**
 * Sends `form` to the CRM on submit. Returns a function that detaches it.
 * @example Zixip.attachForm(document.querySelector('#contact'), { publishableKey: 'zx_pub_…' });
 */
export function attachForm(form: HTMLFormElement, options: AttachFormOptions = {}): () => void {
  const client = clientFor(options);
  addHoneypot(form);
  let sending = false;
  const onSubmit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (sending) return;
    sending = true;
    const button = event.submitter instanceof HTMLButtonElement ? event.submitter : null;
    if (button) button.disabled = true;
    form.setAttribute('aria-busy', 'true');
    try {
      const result = await client.leads.capture(readForm(form, options));
      form.dispatchEvent(new CustomEvent('zixip:success', { detail: result }));
      if (options.onSuccess?.(result, form) !== false) {
        form.reset();
        status(form, form.dataset.zixipSuccess ?? defaultLine(form, 'success'), false);
      }
    } catch (error) {
      form.dispatchEvent(new CustomEvent('zixip:error', { detail: error }));
      options.onError?.(error, form);
      status(form, form.dataset.zixipError ?? defaultLine(form, 'error'), true);
    } finally {
      sending = false;
      if (button) button.disabled = false;
      form.removeAttribute('aria-busy');
    }
  };
  const listener = (event: SubmitEvent) => void onSubmit(event);
  form.addEventListener('submit', listener);
  return () => form.removeEventListener('submit', listener);
}

/**
 * Attaches every `<form data-zixip-form>` on the page (now, or once the page has loaded).
 * @example Zixip.attachForms({ publishableKey: 'zx_pub_…' });
 * @example Zixip.attachForms(); // on a Zixip-hosted site
 */
export function attachForms(options: AttachFormOptions = {}, selector = 'form[data-zixip-form]') {
  if (typeof document === 'undefined') return;
  const run = () => {
    const forms = [...document.querySelectorAll<HTMLFormElement>(selector)].filter(
      (form) => !form.dataset.zixipAttached,
    );
    if (forms.length === 0) return;
    // One client for every form; a missing key or site fails here, once, not per form.
    const shared = { ...options, client: clientFor(options) };
    for (const form of forms) {
      form.dataset.zixipAttached = '1';
      attachForm(form, shared);
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
}

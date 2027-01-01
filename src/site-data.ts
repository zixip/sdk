/**
 * Workspace records in a private site's HTML, filled as the signed-in member (ADR-0027 §2), with
 * no `innerHTML`: names and messages in the CRM are written by strangers (a public form), so they
 * only ever become text. Write the markup; `Zixip.attachData()` fills it:
 *
 *   <table><tbody data-zixip-list="contacts" data-tag="vip" data-stage="won">
 *     <template><tr>
 *       <td data-zixip-field="name"></td>
 *       <td><a data-zixip-field="email"></a></td>              <!-- mailto: set by the SDK -->
 *       <td data-zixip-field="createdAt" data-zixip-format="date"></td>
 *     </tr></template>
 *   </tbody></table>
 *   <p data-zixip-empty hidden>No customers yet.</p>
 *   <p data-zixip-error hidden></p>
 *   <button data-zixip-more hidden>Load more</button>
 *
 * - `data-zixip-list`: contacts, tasks, deals, inbox, links or pages. Other `data-*` attributes are the list's
 *   filters (`data-tag="vip"` → `{ tag: 'vip' }`), as the SDK's `list()` takes them.
 * - `data-zixip-field`: a field of the record (`name`, `stage`, `company`; dots reach inside:
 *   `contact.name`). Text only: set with `textContent`. Lists join with ", ". On an `<a>`, `email`
 *   and `phone` (and fields ending in `Email` / `Phone`) also set `mailto:` / `tel:`, built here;
 *   no other attribute is ever set from a record.
 * - `data-zixip-format`: `date`, `datetime`, `time`, `number` (the browser's language).
 * - Each filled row gets `data-zixip-item="{id}"`, so a button inside knows its record:
 *   `button.closest('[data-zixip-item]').dataset.zixipItem`.
 * - `data-zixip-empty`, `data-zixip-error`, `data-zixip-more` and `data-zixip-loading` belong to
 *   the list whose `id` is their value, or, empty, to the page's only list. Empty is shown when
 *   there's nothing; error gets the error's message as text; more loads the next page.
 *
 * `attachData({ client: zixip })` reuses the page's `Zixip.forSite()`. It returns `{ reload }` to
 * fetch again after a change, and fires `zixip:data` on
 * each list with `{ name, items }`. Only browser APIs.
 */

import type { Zixip } from './client.ts';

/** One page of a list, as the SDK's `list()` gives it. */
interface DataPage {
  data: unknown[];
  nextCursor: string | null;
}

/** What `attachData` reads with: a member client (`Zixip.forSite()`), or a stand-in in tests. */
export type DataSource = (
  name: string,
  params: Record<string, string>,
  cursor: string | undefined,
) => Promise<DataPage>;

export interface AttachDataOptions {
  /** Where to look. Default `document`. */
  root?: ParentNode;
  /**
   * The page's member client (`Zixip.forSite()`), so it isn't made twice. Default: a new one. Any
   * other client (one with an API key) is refused.
   */
  client?: object;
  /** Reads a page of a list. Default: the client's `{name}.list(params)`. */
  source?: DataSource;
}

export interface AttachedData {
  /** Fetches every list again (or the one with this `id` or `data-zixip-list` name). */
  reload(which?: string): Promise<void>;
}

// Only four fixed formats, shared across all rows in the browser's current language.
const FORMATS = ['date', 'datetime', 'time', 'number'] as const;
const formats = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
let locale: string | undefined;

/** `contact.name` → the value inside the record, or undefined. */
function pick(record: unknown, path: string): unknown {
  let value: unknown = record;
  for (const key of path.split('.')) {
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, key)) return undefined;
    value = Reflect.get(value, key);
  }
  return value;
}

/** A value as text: never markup, never a URL. */
function asText(value: unknown, format: string | null, lang: string | undefined): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map((v) => asText(v, format, lang)).join(', ');
  if (typeof value === 'object') {
    const named = 'name' in value ? value.name : undefined;
    return typeof named === 'string' ? named : '';
  }
  // A string, number or boolean from the API (never a function or a symbol).
  const raw =
    typeof value === 'string'
      ? value
      : typeof value === 'number' || typeof value === 'boolean'
        ? `${value}`
        : '';
  if (format && (FORMATS as readonly string[]).includes(format)) {
    const n = format === 'number' ? Number(raw) : Date.parse(raw);
    if (!Number.isFinite(n)) return raw;
    if (locale !== lang) {
      locale = lang;
      formats.clear();
    }
    let display = formats.get(format);
    if (!display) {
      display =
        format === 'number'
          ? new Intl.NumberFormat(lang)
          : new Intl.DateTimeFormat(lang, {
              ...(format !== 'time' && { dateStyle: 'medium' }),
              ...(format !== 'date' && { timeStyle: 'short' }),
            });
      formats.set(format, display);
    }
    return display.format(n);
  }
  return raw;
}

/** `mailto:` for an address, `tel:` for a phone number, built from the value; else null. */
function contactHref(field: string, value: unknown): string | null {
  if (typeof value !== 'string' || value === '') return null;
  const last = field.split('.').at(-1)!.toLowerCase();
  if (last === 'email' || last.endsWith('email')) {
    // One address, nothing that could add headers or another recipient.
    return /^[^\s@<>"',;:?&]+@[^\s@<>"',;:?&/]+$/.test(value) ? `mailto:${encodeURI(value)}` : null;
  }
  if (last === 'phone' || last.endsWith('phone')) {
    const digits = value.replace(/[^\d+]/g, '');
    return /^\+?\d{3,20}$/.test(digits) ? `tel:${digits}` : null;
  }
  return null;
}

/** Puts one record into a row's `data-zixip-field` elements (and the row itself). */
export function fillRecord(row: Element, record: unknown): void {
  const lang = (globalThis as { navigator?: { language?: string } }).navigator?.language;
  for (const el of [row, ...row.querySelectorAll('[data-zixip-field]')]) {
    const field = el.getAttribute('data-zixip-field');
    if (!field) continue;
    const value = pick(record, field);
    el.textContent = asText(value, el.getAttribute('data-zixip-format'), lang);
    if (el.tagName === 'A') {
      const href = contactHref(field, value);
      if (href) el.setAttribute('href', href);
      else el.removeAttribute('href');
    }
  }
  const id = pick(record, 'id');
  if (typeof id === 'string' || typeof id === 'number') {
    row.setAttribute('data-zixip-item', String(id));
  }
}

/** The list's filters: its `data-*` attributes other than the SDK's own. */
function paramsOf(list: HTMLElement): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(list.dataset)) {
    if (key.startsWith('zixip') || value === undefined) continue;
    params[key] = value;
  }
  return params;
}

const isMember = (candidate: object): candidate is Zixip =>
  Reflect.get(candidate, Symbol.for('zixip.siteMember')) === true;

/**
 * The default source: the page's own `Zixip.forSite()` (the core on `window`, which loads the
 * client when it reads), the member's `{name}.list(params)`.
 */
function memberSource(client: object | undefined): DataSource {
  const { Zixip: core }: typeof globalThis & { Zixip?: { forSite(): Zixip } } = globalThis;
  if (!client && !core)
    throw new Error('Zixip.attachData() needs <script src="/_zixip/sdk/core.js">');
  const chosen = client ?? core!.forSite();
  // Records are read only as the signed-in member, never with a key: a key in a page is anyone's.
  if (!isMember(chosen)) {
    throw new Error(
      'Zixip.attachData() reads as the signed-in member: use it on a private site that declares access, with Zixip.forSite() (never an API key)',
    );
  }
  return async (name, params, cursor) => {
    if (name === 'pages') {
      const { pages } = await chosen.pages.list();
      return { data: pages.map((p) => ({ ...p, url: p.share[0] ?? '' })), nextCursor: null };
    }
    const query = { ...params, ...(cursor && { cursor }) };
    if (name === 'links') return chosen.links.listPaged(query);
    if (name === 'contacts' || name === 'tasks' || name === 'deals' || name === 'inbox') {
      return chosen[name].list(query);
    }
    throw new Error(`Zixip.attachData: no list "${name}"`);
  };
}

/**
 * Fills every `[data-zixip-list]` under `root` from the workspace, as the signed-in member, with
 * text only. Returns `{ reload }`.
 */
export async function attachData(options: AttachDataOptions = {}): Promise<AttachedData> {
  const doc = (globalThis as { document?: Document }).document;
  const root = options.root ?? doc;
  if (!root) return { reload: async () => {} };
  const lists = [...root.querySelectorAll<HTMLElement>('[data-zixip-list]')];
  let source: DataSource | undefined = options.source;
  const getSource = () => (source ??= memberSource(options.client));

  /** The list's own empty / error / more / loading element. */
  const partOf = (list: HTMLElement, attr: string): HTMLElement | null => {
    for (const el of root.querySelectorAll<HTMLElement>(`[${attr}]`)) {
      const owner = el.getAttribute(attr);
      if (owner ? owner === list.id : lists.length === 1) return el;
    }
    return null;
  };

  const cursors = new Map<HTMLElement, string | null>();
  const handlers = new Map<HTMLElement, () => void>();
  /** Each list's latest load: an answer to an earlier one (an old filter, its next page) is dropped. */
  const latest = new Map<HTMLElement, number>();
  let loads = 0;

  async function load(list: HTMLElement, more: boolean): Promise<void> {
    const name = list.getAttribute('data-zixip-list') ?? '';
    const template = list.querySelector('template');
    const empty = partOf(list, 'data-zixip-empty');
    const error = partOf(list, 'data-zixip-error');
    const moreButton = partOf(list, 'data-zixip-more');
    const loading = partOf(list, 'data-zixip-loading');
    if (!template) return;
    const cursor = more ? (cursors.get(list) ?? undefined) : undefined;
    // "Load more" with nothing more (or before the first page) does nothing.
    if (more && cursor === undefined) return;
    const id = ++loads;
    latest.set(list, id);
    // A reload starts over: a "Load more" meanwhile must not fetch the old filter's next page.
    if (!more) cursors.delete(list);
    const current = () => latest.get(list) === id;
    if (loading) loading.hidden = false;
    if (error) error.hidden = true;
    try {
      const read = getSource();
      const page = await read(name, paramsOf(list), cursor);
      if (!current()) return;
      if (!more)
        for (const old of list.querySelectorAll(':scope > [data-zixip-item]')) old.remove();
      const rows = list.ownerDocument.createDocumentFragment();
      for (const record of page.data) {
        const row = template.content.firstElementChild?.cloneNode(true);
        if (!(row instanceof Element)) continue;
        fillRecord(row, record);
        rows.append(row);
      }
      list.append(rows);
      cursors.set(list, page.nextCursor);
      if (empty) empty.hidden = !!list.querySelector(':scope > [data-zixip-item]');
      if (moreButton) moreButton.hidden = page.nextCursor === null;
      list.dispatchEvent(
        new CustomEvent('zixip:data', { bubbles: true, detail: { name, items: page.data } }),
      );
    } catch (failure) {
      if (!current()) return;
      if (error) {
        error.textContent =
          failure instanceof Error ? failure.message : 'Something went wrong. Try again.';
        error.hidden = false;
      }
      if (moreButton) moreButton.hidden = true;
    } finally {
      if (loading && current()) loading.hidden = true;
    }
  }

  for (const list of lists) {
    const moreButton = partOf(list, 'data-zixip-more');
    if (moreButton && !handlers.has(list)) {
      const onMore = () => void load(list, true);
      moreButton.addEventListener('click', onMore);
      handlers.set(list, onMore);
    }
  }
  await Promise.all(lists.map((list) => load(list, false)));

  return {
    async reload(which) {
      await Promise.all(
        lists
          .filter(
            (list) =>
              which === undefined ||
              list.id === which ||
              list.getAttribute('data-zixip-list') === which,
          )
          .map((list) => load(list, false)),
      );
    },
  };
}

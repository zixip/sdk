/**
 * Pages on the content domain: link-in-bio profiles, menus and forms. Each save publishes a new
 * version (history is append-only). Reading needs `page:read`; creating `page:write`; publishing
 * `page:publish` (write keys have both). Form responses need `lead:read`; their CSV `lead:export`.
 */
import { type RequestOptions, path } from '../http.ts';
import type { Page, PagePromise } from '../pagination.ts';
import { APIResource } from '../resource.ts';
import type {
  FormBlockProps,
  IsoDateTime,
  MenuBlockProps,
  PageAsset,
  PageBlock,
  PageDoc,
  PageIcon,
  PageKind,
  PageLocale,
  PageTheme,
  ShopBlockProps,
} from '../types.ts';
import { type EditableBlock, completeProps } from '../block-props.ts';
import type { AnalyticsLevel } from './analytics.ts';

export interface PageSummary {
  id: string;
  slug: string;
  kind: PageKind;
  title: string;
  locale: PageLocale;
  status: 'active' | 'archived';
  /**
   * The page's own address on the content domain (zixip.app). Give people `share[0]` instead:
   * a short address that opens the page.
   */
  url: string;
  /**
   * The short addresses that open the page, best first: a `zixip.to` link pointing at it and any
   * names on the workspace's domains. What to print, share or put in a QR code.
   */
  share: string[];
  versionNo: number | null;
  /** A destination on the live version was found dangerous. */
  blocked: boolean;
  /** Held until staff review it. */
  held: boolean;
  updatedAt: IsoDateTime;
  /** Form answers kept from this page. */
  responses: number;
  lastResponseAt: IsoDateTime | null;
  /** On listed form pages, the published settings that determine whether answers are accepted. */
  form?: Pick<FormBlockProps, 'open' | 'closesAt' | 'limit'>;
}

export interface PageDetail extends PageSummary {
  doc: PageDoc;
  /** The document's assets, keyed by asset id. */
  assets: Record<string, PageAsset>;
}

export interface PageList {
  pages: PageSummary[];
  /** The plan's page limit. */
  max: number;
  /** Forms and contact exchange collect (the plan includes contacts). */
  forms: boolean;
  /** Zixip branding on the workspace's pages. */
  branding: 'full' | 'badge' | 'none';
  /** `https://{content domain}`. */
  contentOrigin: string;
}

export interface PageCreateInput {
  /** Up to 80 characters. */
  title: string;
  /** Default `profile`. */
  kind?: PageKind;
  /** The address; defaults to the handle (`{handle}-menu`, `{handle}-form` for those kinds). */
  slug?: string;
  locale: PageLocale;
  /** The first version's document; the kind's starter when omitted. */
  doc?: PageDoc;
  /**
   * Default `true`: live at once. `false` creates it unpublished (visitors see "not available")
   * until the first `publish`; it then starts from the kind's starter, so leave `doc` out.
   */
  publish?: boolean;
}

export interface PageCreated {
  id: string;
  slug: string;
  kind: PageKind;
  title: string;
  /** null while unpublished (`publish: false`). */
  versionNo: number | null;
  url: string;
  /** The document's booking block opened bookings (see `PagePublished`). */
  bookings?: 'started';
}

export interface PagePublishInput {
  title: string;
  /** The language of the page's own labels. */
  locale?: PageLocale;
  doc: PageDoc;
  /**
   * The live `versionNo` your change was made on (`pages.get`; null for a page never published).
   * Given, the publish fails with a `ConflictError` (`details.reason: 'version_conflict'`,
   * `details.currentVersion`) when someone published or restored another version since, instead
   * of replacing their work. Left out, the publish replaces whatever is live.
   */
  baseVersion?: number | null;
}

/** What a publish or a restore answers. */
export interface PagePublished {
  id: string;
  versionNo: number;
  /**
   * Only for a page with a booking block. `started`: the workspace had no booking services, so
   * this publish added a first one (30 minutes, in the page's hours, each booking waiting for the
   * team to confirm it). `closed`: the block was already live with nothing to book, and still is.
   * A block that would newly go live with nothing to book is refused (`invalid_input`,
   * `details.reason: 'nothing_to_book'`).
   */
  bookings?: 'started' | 'closed';
}

export interface PageVersion {
  versionNo: number;
  createdAt: IsoDateTime;
  /** Who published it; null for system actors and keys. */
  by: string | null;
  blocks: number;
  current: boolean;
}

/**
 * Where visitors came from. `qr`, `nfc`, `link`: through the workspace's own QR codes, NFC tags or
 * short links. `direct`: no referrer (a typed address, a bookmark, a QR code made elsewhere).
 */
export type ViewSource =
  | 'qr'
  | 'nfc'
  | 'link'
  | 'direct'
  | 'instagram'
  | 'tiktok'
  | 'facebook'
  | 'whatsapp'
  | 'x'
  | 'youtube'
  | 'linkedin'
  | 'search'
  | 'other';

export interface PageStats {
  level: AnalyticsLevel;
  timezone: string;
  retentionDays: number;
  /** Human views, all time. */
  total: number;
  series: {
    from: string;
    to: string;
    days: { day: string; views: number; visitors: number }[];
  } | null;
  sources: { source: ViewSource; views: number }[] | null;
}

export interface PageClickStats {
  level: AnalyticsLevel;
  timezone: string;
  retentionDays: number;
  from: string | null;
  to: string | null;
  views: number;
  clicks: number;
  ctr: number | null;
  /** Most clicked first. */
  items: {
    blockId: string;
    /** A link id, `#{position}`, `web`, or '' for a block with one link. */
    item: string;
    label: string;
    clicks: number;
    ctr: number | null;
  }[];
}

export interface FormResponse {
  id: string;
  createdAt: IsoDateTime;
  contactId: string | null;
  /** By field id; a multiple choice's picks joined. */
  answers: Record<string, string>;
  /** Hidden fields by name (`utm_source`...). */
  hidden: Record<string, string>;
  /**
   * Files and signatures sent with it (file and signature questions). Open one with
   * `zixip.formFiles.link(id)`: links last minutes, never public.
   */
  files: FormResponseFile[];
}

/** A file or signature sent with a form answer (ADR-0023). */
export interface FormResponseFile {
  id: string;
  kind: 'file' | 'signature';
  /** The question's field id. */
  field: string;
  name: string;
  contentType: string;
  /** Bytes. */
  size: number;
  /** `pdf_script`: the PDF has scripts; open it with care. */
  flags: string[];
  /** Signatures: how, by whom, when, from where (a keyed hash) and the text agreed to. */
  signature: SignatureEvidence | null;
}

export interface SignatureEvidence {
  method: 'drawn' | 'typed';
  /** The typed name; '' when only drawn. */
  name: string;
  signedAt: IsoDateTime;
  /** Keyed hash of the IP it was signed from; '' when unknown. */
  ipHash: string;
  /** The form's words the person agreed to by signing, and their SHA-256 (hex). */
  agreement: string;
  agreementSha256: string;
}

export interface FormResponsePage extends Page<FormResponse> {
  total: number;
}

export type FormFieldKind =
  | 'name'
  | 'email'
  | 'phone'
  | 'text'
  | 'longtext'
  | 'choice'
  | 'date'
  | 'number'
  | 'url'
  | 'checkbox'
  | 'rating'
  | 'file'
  | 'signature';

export interface FormResponsesSummary {
  total: number;
  /** Responses in the last 7 days. */
  last7: number;
  views: number | null;
  /** `total / views`, at most 1. */
  completion: number | null;
  fields: {
    id: string;
    label: string;
    kind: FormFieldKind;
    answered: number;
    options?: { value: string; count: number }[];
    average?: number | null;
    min?: number | null;
    max?: number | null;
    latest?: string[];
    other?: string[];
  }[];
}

/** `zixip.pages.responses`: answers to a form page. */
export class PageResponses extends APIResource {
  /**
   * A form page's responses, newest first, 50 per page.
   * @example for await (const r of zixip.pages.responses.list(pageId)) console.log(r.answers);
   */
  list(
    pageId: string,
    params: { cursor?: string } = {},
    options?: RequestOptions,
  ): PagePromise<FormResponse, FormResponsePage> {
    return this.paginate<FormResponse, FormResponsePage>(async (cursor) => {
      const res = await this.getJson<{
        responses: FormResponse[];
        nextCursor: string | null;
        total: number;
      }>(path`/pages/${pageId}/responses`, { cursor: cursor ?? params.cursor }, options);
      return {
        data: res.responses,
        nextCursor: res.nextCursor,
        hasMore: res.nextCursor !== null,
        total: res.total,
      };
    });
  }

  /** KPIs and one summary per question of the published form. */
  summary(pageId: string, options?: RequestOptions): Promise<FormResponsesSummary> {
    return this.getJson(path`/pages/${pageId}/responses/summary`, undefined, options);
  }

  /** Every response as CSV text. Needs `lead:export` (a signed-in owner or admin). */
  exportCsv(pageId: string, options?: RequestOptions): Promise<string> {
    return this.send<string>(
      'GET',
      path`/pages/${pageId}/responses.csv`,
      { responseType: 'text' },
      options,
    );
  }
}

/** `zixip.pages`. */
/** Which block an edit targets: the page's only one of that type, or `blockId` when it has more. */
export interface BlockEditOptions extends RequestOptions {
  blockId?: string;
}

/** What a block edit or theme change published. */
export interface PageEdited {
  id: string;
  versionNo: number;
  /** The edited (or added) block. */
  blockId?: string;
}

/**
 * A theme change: only the fields given change. `brand` is the business's color (`#E8590C`) on
 * buttons and accents, their text black or white by contrast; `'default'` goes back to the
 * palette's. `icon: 'default'` puts Zixip's favicon back.
 */
type Clearable =
  | 'icon'
  | 'brand'
  | 'buttonColor'
  | 'background'
  | 'headingFont'
  | 'bodyFont'
  | 'header'
  | 'coverArt';

/**
 * `setTheme`'s input: only the fields given change, and `'default'` takes a setting away (the
 * palette's colors and background, headings in the body font, the body in `font` or DM Sans, theme artwork and layout).
 */
export type PageThemeChange = Partial<Omit<PageTheme, Clearable>> & {
  /** `#RRGGBB`, or `'default'`. */
  brand?: string;
  /** The link buttons' own `#RRGGBB` when they differ from `brand`, or `'default'`. */
  buttonColor?: string;
  background?: NonNullable<PageTheme['background']> | 'default';
  headingFont?: NonNullable<PageTheme['headingFont']> | 'default';
  bodyFont?: NonNullable<PageTheme['bodyFont']> | 'default';
  header?: NonNullable<PageTheme['header']> | 'default';
  coverArt?: NonNullable<PageTheme['coverArt']> | 'default';
  icon?: PageIcon | 'default';
};

type FormField = FormBlockProps['fields'][number];
type MenuSection = MenuBlockProps['sections'][number];
type MenuItem = MenuSection['items'][number];
type Loose<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

/** `editForm`'s input: questions may leave out `required` (false) and `options` ([]). */
export type FormEdit = Partial<Omit<FormBlockProps, 'fields'>> & {
  fields?: Loose<FormField, 'required' | 'options'>[];
};

/** `editMenu`'s input: items may leave out `price` and `note` (''), sections `name`. */
export type MenuEdit = Partial<Omit<MenuBlockProps, 'sections'>> & {
  sections?: (Loose<Omit<MenuSection, 'items'>, 'name'> & {
    items: Loose<MenuItem, 'price' | 'note'>[];
  })[];
};

/** `editShop`'s input: the shop's settings (its products come from Inventory). */
export type ShopEdit = Partial<Omit<ShopBlockProps, 'items'>>;

/** A block id the document doesn't use yet. */
function newBlockId(doc: PageDoc): string {
  const used = new Set(doc.blocks.map((b) => b.id));
  for (;;) {
    const id = Array.from({ length: 10 }, () => Math.floor(Math.random() * 36).toString(36)).join(
      '',
    );
    if (!used.has(id)) return id;
  }
}

export class Pages extends APIResource {
  readonly responses = new PageResponses(this.core);

  /**
   * The workspace's pages, with the plan's page limit and branding.
   * @example const { pages } = await zixip.pages.list();
   */
  list(options?: RequestOptions): Promise<PageList> {
    return this.getJson<PageList>('/pages', undefined, options);
  }

  /** One page with its current document and assets. */
  /**
   * A page's content to keep: its summary, document (blocks, theme) and uploads' addresses.
   * @example await Bun.write('page.json', JSON.stringify(await zixip.pages.export(id)));
   */
  export(
    pageId: string,
    options?: RequestOptions,
  ): Promise<{ exportedAt: IsoDateTime; page: PageDetail }> {
    return this.getJson(path`/pages/${pageId}/export.json`, undefined, options);
  }

  async get(pageId: string, options?: RequestOptions): Promise<PageDetail> {
    const res = await this.getJson<{ page: PageDetail }>(
      path`/pages/${pageId}`,
      undefined,
      options,
    );
    return res.page;
  }

  /**
   * Creates a page. Safe to retry: an idempotency key is generated when you don't pass one.
   * @example const page = await zixip.pages.create({ title: 'Café Luna', locale: 'es' });
   */
  async create(input: PageCreateInput, options?: RequestOptions): Promise<PageCreated> {
    const res = await this.send<{ page: PageCreated }>(
      'POST',
      '/pages',
      { body: input, autoIdempotencyKey: true },
      options,
    );
    return res.page;
  }

  /**
   * Publishes a new version of the page (title, labels' language and document). Live within
   * about a minute. Pass `baseVersion` so a teammate's publish in between isn't overwritten.
   * @example
   * const page = await zixip.pages.get(pageId);
   * await zixip.pages.update(pageId, {
   *   title: page.title,
   *   doc: { ...page.doc, theme: { preset: 'night' } },
   *   baseVersion: page.versionNo,
   * });
   */
  async update(
    pageId: string,
    input: PagePublishInput,
    options?: RequestOptions,
  ): Promise<PagePublished> {
    const res = await this.send<{ page: PagePublished }>(
      'PUT',
      path`/pages/${pageId}`,
      { body: input },
      options,
    );
    return res.page;
  }

  /**
   * Adds or changes the page's shop: Inventory as a small online shop. Visitors pick quantities
   * and "Order" records the order and sends it to `checkout` (WhatsApp, a text message, your own
   * payment page or email). Settings left out keep their value; a new shop starts with
   * `source: 'all'` and `contact: 'optional'`, and goes at the end of the page. Prices, pictures
   * and sold-out stay live from Inventory; Zixip never takes the payment.
   * @example
   * await zixip.pages.editShop(pageId, { checkout: { via: 'whatsapp', whatsapp: '+573001234567' } });
   */
  editShop(pageId: string, shop: ShopEdit, options?: BlockEditOptions): Promise<PageEdited> {
    return this.#editBlock(pageId, 'shop', shop, options);
  }

  /**
   * Sets a menu's sections and items (send all of `sections`); the title and other settings left
   * out stay. On a page without a menu, one is added at the end.
   * @example
   * await zixip.pages.editMenu(pageId, {
   *   sections: [{ name: 'Coffee', items: [{ name: 'Latte', price: '$4.50' }] }],
   * });
   */
  editMenu(pageId: string, menu: MenuEdit, options?: BlockEditOptions): Promise<PageEdited> {
    return this.#editBlock(pageId, 'menu', menu, options);
  }

  /**
   * Sets a form's questions (send all of `fields`; keep each question's `id` when rewording it so
   * earlier answers stay matched) and texts. On a page without a form, one is added at the end.
   * @example
   * await zixip.pages.editForm(pageId, {
   *   fields: [{ id: 'name', kind: 'name', label: 'Your name', required: true }],
   * });
   */
  editForm(pageId: string, form: FormEdit, options?: BlockEditOptions): Promise<PageEdited> {
    return this.#editBlock(pageId, 'form', form, options);
  }

  /**
   * Changes how the page looks: palette, brand color, buttons, font, header layout and favicon.
   * Only the fields given change.
   * @example await zixip.pages.setTheme(pageId, { preset: 'paper', brand: '#E8590C', icon: { type: 'emoji', emoji: '☕' } });
   */
  async setTheme(
    pageId: string,
    change: PageThemeChange,
    options?: RequestOptions,
  ): Promise<PageEdited> {
    const page = await this.get(pageId, options);
    const theme: PageTheme = { ...page.doc.theme };
    for (const [key, value] of Object.entries(change)) {
      if (value === undefined) continue;
      // No theme setting has a value called 'default', so it always means "take this away".
      if (value === 'default') Reflect.deleteProperty(theme, key);
      else Object.assign(theme, { [key]: value });
    }
    return this.update(pageId, { title: page.title, doc: { ...page.doc, theme } }, options);
  }

  async #editBlock(
    pageId: string,
    type: EditableBlock,
    given: object,
    options: BlockEditOptions = {},
  ): Promise<PageEdited> {
    const { blockId, ...request } = options;
    const page = await this.get(pageId, request);
    const ofType = page.doc.blocks.filter((b) => b.type === type);
    const target = blockId
      ? ofType.find((b) => b.id === blockId)
      : ofType.length === 1
        ? ofType[0]
        : undefined;
    if (blockId && !target) throw new TypeError(`No ${type} block ${blockId} on this page`);
    if (!blockId && ofType.length > 1) {
      throw new TypeError(
        `This page has ${ofType.length} ${type} blocks (${ofType.map((b) => b.id).join(', ')}): pass blockId`,
      );
    }
    const props = completeProps(type, target?.props, {
      ...given,
    });
    const id = target?.id ?? newBlockId(page.doc);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the API checks the whole document
    const block = { ...target, id, type, props } as PageBlock;
    const blocks = target
      ? page.doc.blocks.map((b) => (b.id === id ? block : b))
      : [...page.doc.blocks, block];
    const published = await this.update(
      pageId,
      { title: page.title, doc: { ...page.doc, blocks } },
      request,
    );
    return { ...published, blockId: id };
  }

  /** Takes a page offline (`archived`) or brings it back (`active`). */
  async setStatus(
    pageId: string,
    status: 'archived' | 'active',
    options?: RequestOptions,
  ): Promise<{ id: string; status: 'archived' | 'active' }> {
    const res = await this.send<{ page: { id: string; status: 'archived' | 'active' } }>(
      'PUT',
      path`/pages/${pageId}/status`,
      { body: { status } },
      options,
    );
    return res.page;
  }

  /** Takes a page offline (same as `setStatus(pageId, 'archived')`). */
  archive(pageId: string, options?: RequestOptions) {
    return this.setStatus(pageId, 'archived', options);
  }

  /** Brings an archived page back (same as `setStatus(pageId, 'active')`). */
  restore(pageId: string, options?: RequestOptions) {
    return this.setStatus(pageId, 'active', options);
  }

  /** The page's last 50 versions, newest first. */
  async versions(pageId: string, options?: RequestOptions): Promise<PageVersion[]> {
    const res = await this.getJson<{ versions: PageVersion[] }>(
      path`/pages/${pageId}/versions`,
      undefined,
      options,
    );
    return res.versions;
  }

  /** Publishes an earlier version again, as a new version. */
  async restoreVersion(
    pageId: string,
    versionNo: number,
    options?: RequestOptions,
  ): Promise<PagePublished> {
    const res = await this.send<{ page: PagePublished }>(
      'POST',
      path`/pages/${pageId}/versions/${versionNo}/restore`,
      {},
      options,
    );
    return res.page;
  }

  /** Human views of the page over the last `days` (default 30). Needs `analytics:read`. */
  stats(
    pageId: string,
    params: { days?: number } = {},
    options?: RequestOptions,
  ): Promise<PageStats> {
    return this.getJson(path`/pages/${pageId}/stats`, params, options);
  }

  /** Clicks per link, button and card of the page, with CTR. Needs `analytics:read`. */
  clicks(
    pageId: string,
    params: { days?: number } = {},
    options?: RequestOptions,
  ): Promise<PageClickStats> {
    return this.getJson(path`/pages/${pageId}/clicks`, params, options);
  }

  /**
   * Google reviews blocks: how many places the plan covers (`max`) and the pages show (`used`),
   * and whether `searchPlaces` is switched on (`available`).
   */
  reviewPlaces(options?: RequestOptions): Promise<ReviewPlaces> {
    return this.getJson('/places', undefined, options);
  }

  /**
   * Place ids on Google matching a business's name and city, best first (for a `reviews` block's
   * `placeId`). Ids only: check one with `https://www.google.com/maps/search/?api=1&query={name}&query_place_id={id}`.
   */
  searchPlaces(
    query: string,
    lang: 'en' | 'es' = 'en',
    options?: RequestOptions,
  ): Promise<{ places: { id: string }[] }> {
    return this.getJson('/places/search', { q: query, lang }, options);
  }
}

export interface ReviewPlaces {
  /** Place search is switched on for this server. */
  available: boolean;
  max: number;
  used: number;
  /** The place ids live pages show, within the plan. */
  places: string[];
}

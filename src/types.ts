/**
 * Types shared across resources. Resource-specific request and response types live next to their
 * resource in `src/resources/*.ts`; everything is re-exported from the package root.
 *
 * Conventions: timestamps are ISO 8601 strings (`2026-12-02T15:04:05.000Z`); ids are UUIDs except
 * user ids (opaque strings). Inputs that take an instant accept a `Date` or an ISO string.
 */

// The page document's types are generated from the schema the API validates pages with.
import type {
  MenuBlockProps,
  PageBlockCover,
  PageBlockPropsMap,
  PageBlockType,
  PageSeo,
  PageTheme,
} from './page-blocks.gen.ts';

/** An ISO 8601 timestamp as the API sends it. */
export type IsoDateTime = string;
/** `YYYY-MM-DD`. */
export type IsoDate = string;
/** An instant you send: a `Date`, or an ISO 8601 string with an offset (`2026-12-03T15:00:00Z`). */
export type DateInput = Date | string;

export type Brand = 'zixip' | 'untura';

/** Every permission string the API knows. API keys get a subset (see {@link KeyScope}). */
export type Permission = KnownPermission | (string & {});

/** The workspace permissions this SDK version knows by name. */
export type KnownPermission =
  | 'link:read'
  | 'link:write'
  | 'link:publish'
  | 'page:read'
  | 'page:write'
  | 'page:publish'
  /** Opening a private site as a member (every role). */
  | 'site:view'
  | 'record:read'
  | 'record:write'
  | 'record:manage'
  | 'lead:read'
  | 'lead:write'
  | 'lead:export'
  | 'lead:capture'
  | 'analytics:read'
  | 'member:manage'
  | 'billing:read'
  | 'billing:manage'
  | 'org:transfer'
  | 'org:delete'
  | 'entry_point:claim'
  | 'entry_point:transfer'
  | 'apikey:manage'
  | 'integration:manage'
  | 'inventory:read'
  | 'inventory:assign'
  | 'inventory:configure_unclaimed'
  | 'batch:verify'
  /** CRM setup: pipeline stages, newsletter settings, booking setup. */
  | 'crm:manage'
  /** Sending newsletters to many contacts at once. */
  | 'mail:broadcast';

/**
 * What an API key can do: `read` looks, `write` also changes (never billing or keys; the team only
 * through MCP, when the key is made with `team`), `public` (publishable, `zx_pub_…`) only adds
 * leads from a website.
 */
export type KeyAccess = 'public' | 'read' | 'write';

/** Permissions of each key access level (intersected with its creator's current permissions). */
export const KEY_SCOPES = {
  read: ['link:read', 'page:read', 'lead:read', 'record:read', 'analytics:read'],
  write: [
    'link:read',
    'page:read',
    'lead:read',
    'record:read',
    'record:write',
    'record:manage',
    'analytics:read',
    'link:write',
    'link:publish',
    'page:write',
    'page:publish',
    'lead:write',
    'lead:capture',
    'integration:manage',
    'crm:manage',
    'mail:broadcast',
  ],
  /** Publishable: only adds leads, so it can sit in a public page. */
  public: ['lead:capture'],
} as const satisfies Record<KeyAccess, readonly Permission[]>;
export type KeyScope = (typeof KEY_SCOPES)['write'][number];

/** A teammate as the CRM shows them (task assignee, deal owner, completer). */
export interface Person {
  id: string;
  name: string | null;
  email: string;
}

/** The contact a task or deal is about. */
export interface ContactRef {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string;
}

// ── Link destinations and smart routing ─────────────────────────────────────────────────────────

/**
 * Where a link sends people. A `url` without a scheme gets `https://` and `http://` is upgraded;
 * phone numbers are stored E.164 (`+573001234567`).
 */
export type Target =
  | { type: 'url'; url: string }
  /** One of the workspace's pages. */
  | { type: 'page'; pageId: string }
  | { type: 'tel'; number: string }
  | { type: 'sms'; number: string; body?: string }
  | { type: 'mail'; to: string; subject?: string; body?: string };

export type RuleOs = 'ios' | 'android' | 'windows' | 'macos' | 'linux';

/** A smart-routing rule, checked in order before the default destination. */
export type RoutingRule =
  | { kind: 'os'; os: RuleOs[]; target: Target }
  /** ISO 3166-1 alpha-2 codes (`CO`, `US`). */
  | { kind: 'country'; countries: string[]; target: Target }
  | {
      kind: 'schedule';
      /** From this instant (ISO with offset). */
      after?: string;
      /** Until this instant (ISO with offset). */
      before?: string;
      /** Weekly hours: `days` 0 (Monday) to 6 (Sunday), `from`/`to` as `HH:MM` in `timezone`. */
      weekly?: { timezone: string; days: number[]; from: string; to: string };
      target: Target;
    }
  /** A/B split: `weight` percent of visitors (all A/B weights together at most 99). */
  | { kind: 'ab'; weight: number; target: Target };

/** A link's QR code design. */
export interface QrDesign {
  v: 1;
  /** `#RRGGBB`. */
  fg: string;
  bg: string;
  modules: 'square' | 'rounded' | 'dots';
  finders: 'square' | 'rounded' | 'circle';
  /** A `data:image/(png|jpeg|webp);base64,...` logo (≤150 KB) sized 0.15–0.3 of the code. */
  logo: { src: string; size: number } | null;
  frame: { style: 'box' | 'banner'; text: string; color: string } | null;
}

// ── Pages ───────────────────────────────────────────────────────────────────────────────────────

export type PageKind = 'profile' | 'menu' | 'form';
export type PageLocale = 'es' | 'en';

export type * from './page-blocks.gen.ts';

/** A palette preset. */
export type PageThemePreset = PageTheme['preset'];

/** The favicon: the profile photo, a page image, one emoji, or one or two initials. */
export type PageIcon = NonNullable<PageTheme['icon']>;

/** A menu section: a name, an optional line under it, and its items. */
export type MenuSectionProps = MenuBlockProps['sections'][number];

/**
 * One menu dish or drink. Prices are free text, written the way the place prints them ("$18.000",
 * "12 €"). With `productId` (an Inventory product), publishing fills name, price, note and
 * `soldOut` from the product, and a change to the product republishes the page.
 */
export type MenuItemProps = MenuSectionProps['items'][number];

/**
 * One block of a page: `props` depend on `type` (`PageBlock<'shop'>` is a shop block). The list
 * and every block's props come from the API's own schema (page-blocks.gen.ts).
 */
export type PageBlock<T extends PageBlockType = PageBlockType> = {
  [K in T]: {
    /** 6–12 lowercase letters and digits, unique within the page. */
    id: string;
    type: K;
    props: PageBlockPropsMap[K];
    /** Optional image above this section. For the profile header use props.cover and the theme. */
    cover?: K extends 'header' ? never : PageBlockCover;
    /** Kept in the document but off the published page. */
    hidden?: boolean;
    /** Off the page and out of the editor's list until restored. */
    archived?: boolean;
  };
}[T];

/** A page's document (version 1): theme, up to 40 blocks, SEO and options. */
export interface PageDoc {
  v: 1;
  theme: PageTheme;
  blocks: PageBlock[];
  seo?: PageSeo;
  /** Visitors confirm before seeing the page; also kept out of search. */
  sensitive?: boolean;
  /** Until `until`, the page's address redirects every visitor to `url`. */
  redirect?: { url: string; until: string };
}

/** An uploaded file as a page references it. */
export interface PageAsset {
  /** Storage key (`<uuid>.webp`). */
  k: string;
  t: 'image' | 'pdf';
  w: number;
  h: number;
}

/** `Date | string` → ISO string; null and undefined pass through. */
export function toIso(value: DateInput): string;
export function toIso(value: DateInput | null): string | null;
export function toIso(value: DateInput | null | undefined): string | null | undefined;
export function toIso(value: DateInput | null | undefined): string | null | undefined {
  return value instanceof Date ? value.toISOString() : value;
}

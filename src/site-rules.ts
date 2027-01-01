import { ownBytes } from './http.ts';

/** What a site may hold. Checked by the API on every deploy; the SDK checks them first. */
export const SITE_LIMITS = {
  /** Files per version. */
  files: 200,
  /** Bytes per file (5 MB). */
  fileBytes: 5 * 1024 * 1024,
  /** Bytes per version (25 MB). */
  versionBytes: 25 * 1024 * 1024,
  /** Characters per path. */
  pathLength: 200,
} as const;

/** File extensions a site may serve, with the content type each is served as. */
export const SITE_FILE_TYPES: Readonly<Record<string, string>> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
};

const PATH_RE = /^(?:[A-Za-z0-9_][A-Za-z0-9._-]*\/)*[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/** Whether deploying these bytes at this path requires text content review. */
export function siteTextPath(filePath: string): boolean {
  const type = SITE_FILE_TYPES[filePath.split('.').at(-1)?.toLowerCase() ?? ''];
  return !!type && (type.includes('charset=utf-8') || type === 'image/svg+xml');
}

/**
 * A file's path as the site serves it (`assets/app.js`; a leading `./` or `/` is dropped), or
 * null when the API would refuse it: `..`, hidden files, characters other than letters, digits,
 * `.`, `_`, `-`, or a type a site can't serve (see {@link SITE_FILE_TYPES}).
 */
export function sitePath(raw: string): string | null {
  const clean = raw.replaceAll('\\', '/').replace(/^\.?\//, '');
  if (!clean || clean.length > SITE_LIMITS.pathLength || !PATH_RE.test(clean)) return null;
  if (clean.split('/').some((part) => part === '..' || part.startsWith('.'))) return null;
  const extension = clean.split('.').pop()?.toLowerCase() ?? '';
  return Object.hasOwn(SITE_FILE_TYPES, extension) ? clean : null;
}

/** SHA-256 of `bytes` as hex, with WebCrypto. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle;
  if (!subtle) {
    throw new TypeError(
      'crypto.subtle is unavailable here: pass `hash`, or use deployDir from @zixip/sdk/node',
    );
  }
  const digest = await subtle.digest('SHA-256', ownBytes(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

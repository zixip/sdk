/** Checks shared by the SDK publisher, CLI and hosted site's API. */
import { ConflictError, EntitlementError, PermissionError, ValidationError } from './errors.ts';
import { type RequestOptions, ownBytes } from './http.ts';
import { sha256Hex, SITE_LIMITS, SITE_FILE_TYPES, sitePath, siteTextPath } from './site-rules.ts';
import type {
  Site,
  Sites,
  SiteList,
  SitePublishInput,
  SiteFileContent,
  SiteFiles,
  PreparedFile,
  SiteDeployOptions,
  SiteDeployResult,
} from './resources/sites.ts';

export { sha256Hex, SITE_LIMITS, SITE_FILE_TYPES, sitePath, ValidationError };
export type { PreparedFile };

const encoder = new TextEncoder();

async function toBytes(content: SiteFileContent): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof content === 'string') return encoder.encode(content);
  if (content instanceof ArrayBuffer) return new Uint8Array(content);
  if (ArrayBuffer.isView(content)) return ownBytes(content);
  if (typeof Blob !== 'undefined' && content instanceof Blob) {
    return new Uint8Array(await content.arrayBuffer());
  }
  throw new TypeError('A site file is a string, bytes or a Blob');
}

const invalid = (message: string, details?: unknown) =>
  new ValidationError({ code: 'invalid_input', message, details });

/**
 * Normalizes and checks a site's files against {@link SITE_LIMITS} before anything is sent.
 * Throws a `ValidationError` naming the offending paths.
 */
const isFileList = (
  files: SiteFiles,
): files is readonly { path: string; content: SiteFileContent }[] => Array.isArray(files);

export async function prepare(
  files: SiteFiles,
  hash: (bytes: Uint8Array) => Promise<string> = sha256Hex,
  access?: readonly string[],
): Promise<PreparedFile[]> {
  if (access?.length) {
    const { siteAccessProblem } = await import('./site-access.ts');
    const problem = siteAccessProblem(access);
    if (problem) throw invalid(problem, { reason: 'site_access' });
  }
  const entries = isFileList(files)
    ? files
    : Object.entries(files).map(([p, content]) => ({
        path: p,
        content,
      }));
  if (entries.length === 0) throw invalid('A site needs at least an index.html');
  if (entries.length > SITE_LIMITS.files) {
    throw invalid(`A site can have at most ${SITE_LIMITS.files} files (got ${entries.length})`, {
      files: entries.length,
      max: SITE_LIMITS.files,
    });
  }
  // A rejected path can appear in messages, CLI output and telemetry. Check it first.
  for (const entry of entries) checkSiteFilename(entry.path);
  const badPaths = entries.filter((e) => !sitePath(e.path)).map((e) => e.path);
  if (badPaths.length > 0) {
    throw invalid(
      `Unsupported file paths or types: ${badPaths.slice(0, 10).join(', ')}${badPaths.length > 10 ? ', …' : ''}. Paths are relative, without hidden parts or "..", and the type must be one of: ${Object.keys(SITE_FILE_TYPES).join(', ')}`,
      { paths: badPaths },
    );
  }
  const seen = new Set<string>();
  const prepared: PreparedFile[] = [];
  let total = 0;
  for (const entry of entries) {
    const clean = sitePath(entry.path)!;
    if (seen.has(clean)) throw invalid(`Duplicate path: ${clean}`, { path: clean });
    seen.add(clean);
    const bytes = await toBytes(entry.content);
    if (bytes.byteLength > SITE_LIMITS.fileBytes) {
      throw invalid(`${clean} is ${mb(bytes.byteLength)}; a file can be at most 5 MB`, {
        path: clean,
        bytes: bytes.byteLength,
        max: SITE_LIMITS.fileBytes,
      });
    }
    total += bytes.byteLength;
    prepared.push({ path: clean, bytes, sha256: '' });
  }
  if (total > SITE_LIMITS.versionBytes) {
    throw invalid(`The site is ${mb(total)}; a version can hold at most 25 MB`, {
      bytes: total,
      max: SITE_LIMITS.versionBytes,
    });
  }
  if (!seen.has('index.html')) throw invalid('A site needs an index.html at its root');
  const error = siteFileError(prepared, !!access?.length);
  if (error) throw invalid(error.message, error.details);
  await Promise.all(
    prepared.map(async (file) => {
      file.sha256 = await hash(file.bytes);
    }),
  );
  return prepared;
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** What the strict CSP of a site that declares access would block (ADR-0027 §8). */
export interface StrictProblem {
  /** 1-based line in the file. */
  line: number;
  problem: 'inline_script' | 'inline_handler' | 'javascript_url' | 'external_script';
  /** For `external_script`: the script's host. */
  host?: string;
}

/** At most this many problems are kept per file. */
const STRICT_PROBLEMS_MAX = 20;

/** `<script` tags with their attributes (up to the tag's `>`). */
const SCRIPT_TAG_RE = /<script\b([^>]*)>/gi;
/** A tag with an event handler attribute (`onclick=`, `onerror =`). */
const HANDLER_RE = /<[a-z][^>]*?[\s"'/]on[a-z]+\s*=/gi;
/** A URL attribute and its value. */
const URL_ATTR_RE =
  /\b(?:href|src|action|formaction|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
/** `type=` values of script blocks a browser never runs (data, templates). */
const DATA_SCRIPT_RE =
  /\btype\s*=\s*["']?\s*(?!module\b|importmap\b|text\/javascript\b|application\/javascript\b|text\/ecmascript\b|application\/ecmascript\b|["'\s>])[a-z]/i;
const SRC_RE = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

/** An attribute's URL as a browser reads it: entities decoded, spaces and controls dropped. */
function attributeUrl(raw: string): string {
  return (
    raw
      .replace(/&#x0*([0-9a-f]+);?/gi, (_, h: string) =>
        String.fromCodePoint(parseInt(h, 16) % 0x110000),
      )
      .replace(/&#0*(\d+);?/g, (_, d: string) => String.fromCodePoint(Number(d) % 0x110000))
      .replace(/&colon;/gi, ':')
      .replace(/&tab;|&newline;/gi, '')
      // Browsers drop control characters and spaces in a URL's scheme (`java\tscript:`).
      // oxlint-disable-next-line no-control-regex -- matching them is the point
      .replace(/[\u0000-\u0020]/g, '')
  );
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/**
 * What in a file the strict CSP of a site that declares access would block, so the deploy can
 * name the file and line (ADR-0027 §8): `<script>` without `src` (except data blocks such as
 * JSON-LD), `on*=` handlers, `javascript:` URLs, and `<script src>` on another host. Read from
 * every file's text as uploaded, since a deploy may serve any file under an `.html` path.
 */
export function strictScriptProblems(text: string | null): StrictProblem[] {
  if (text === null) return [];
  const problems: StrictProblem[] = [];
  const add = (index: number, problem: StrictProblem['problem'], host?: string) => {
    if (problems.length < STRICT_PROBLEMS_MAX) {
      problems.push({ line: lineAt(text, index), problem, ...(host && { host }) });
    }
  };
  for (const match of text.matchAll(SCRIPT_TAG_RE)) {
    const attrs = match[1] ?? '';
    const src = SRC_RE.exec(attrs);
    const value = (src?.[1] ?? src?.[2] ?? src?.[3] ?? '').trim();
    if (!src) {
      if (!DATA_SCRIPT_RE.test(attrs)) add(match.index, 'inline_script');
      continue;
    }
    // Same origin is a path (`/_zixip/sdk.js`, `app.js`); anything with a scheme or `//` isn't.
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\\)/i.test(value)) {
      let host = '';
      try {
        host = new URL(value, 'https://site.invalid').hostname;
      } catch {
        host = '';
      }
      // A `javascript:` src is reported with the other URL attributes below.
      if (!/^javascript:/i.test(attributeUrl(value))) {
        add(match.index, 'external_script', host || undefined);
      }
    }
  }
  for (const match of text.matchAll(HANDLER_RE)) add(match.index, 'inline_handler');
  for (const match of text.matchAll(URL_ATTR_RE)) {
    if (/^javascript:/i.test(attributeUrl(match[1] ?? match[2] ?? match[3] ?? ''))) {
      add(match.index, 'javascript_url');
    }
  }
  return problems.sort((a, b) => a.line - b.line);
}

const utf8 = new TextDecoder('utf-8', { fatal: false });
const utf16le = new TextDecoder('utf-16le', { fatal: false });

/**
 * A file's bytes as a browser would read them if they were served as text: UTF-16 when they start
 * with its byte-order mark, else UTF-8 (bad sequences become U+FFFD, as browsers show them). Read
 * whatever path a file was uploaded under: the bytes are stored once per org and a deploy can serve
 * them under any path, so `logo.png` today can be `index.html` tomorrow.
 */
export function decodeSiteText(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return utf16le.decode(bytes);
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = new Uint8Array(bytes.length - (bytes.length % 2));
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      swapped[i] = bytes[i + 1]!;
      swapped[i + 1] = bytes[i]!;
    }
    return utf16le.decode(swapped);
  }
  return utf8.decode(bytes);
}

// Recognize complete credential formats, never publishable form keys or abbreviated examples.
const SECRET =
  /(?:zx|ut)_(?:live_[a-z0-9]{8}|oac|oat|ort|ocs)_[A-Za-z0-9_-]{43}|whsec_[A-Za-z0-9+/]{32}|-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----/;

export function siteCredentialError(path: string, text: string | null) {
  const hidden = SECRET.test(path);
  if (!hidden && (!text || !SECRET.test(text))) return null;
  // A filename can contain a credential too. No matching text belongs in logs or diagnostics.
  return {
    message: `Remove the secret credential from ${hidden ? 'the filename' : path}. Use Zixip.forSite() without a key on a hosted site.`,
    details: { field: 'files', reason: 'site_secret', ...(hidden ? {} : { path }) },
  };
}

/** Reject a credential in the filename before a diagnostic can repeat it. */
export function checkSiteFilename(path: string) {
  const error = siteCredentialError(path, null);
  if (error) throw invalid(error.message, error.details);
}

/** Check the same served text as the API before creating a site or changing its visibility. */
export function siteFileError(
  files: readonly { path: string; bytes: Uint8Array }[],
  strict: boolean,
) {
  for (const { path, bytes } of files) {
    const text = siteTextPath(path) ? decodeSiteText(bytes) : null;
    const secret = siteCredentialError(path, text);
    if (secret) return secret;
    if (!strict || !/\.html?$/i.test(path)) continue;
    const problems = strictScriptProblems(text).map((p) => ({ path, ...p }));
    const first = problems[0];
    if (first)
      return {
        message: `A private tool runs only its own .js files. ${path} line ${first.line} has ${first.problem.replaceAll('_', ' ')}.`,
        details: { field: 'files', reason: 'strict_csp', problems },
      };
  }
  return null;
}

/** Runs `work` over `items`, `limit` at a time. */
async function eachLimit<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const item = items[next++]!;
      await work(item);
    }
  });
  await Promise.all(workers);
}

/** Only a validation error naming missing files may retry a publish. */
export function missingHashes(error: unknown): string[] | null {
  if (
    !(error instanceof Error) ||
    !('code' in error) ||
    error.code !== 'invalid_input' ||
    !('details' in error)
  )
    return null;
  const details = error.details;
  if (
    !details ||
    typeof details !== 'object' ||
    !('missing' in details) ||
    !Array.isArray(details.missing)
  )
    return null;
  const hashes = details.missing.filter((h): h is string => typeof h === 'string');
  return hashes.length ? hashes : null;
}

/** The same incremental publish for the SDK and signed-in dashboard, each using its own transport. */
export async function publishPrepared(
  files: readonly PreparedFile[],
  options: SiteDeployOptions & {
    check(hashes: string[]): Promise<string[]>;
    upload(file: PreparedFile): Promise<unknown>;
    publish(
      body: Pick<SiteDeployOptions, 'spa' | 'note' | 'access' | 'expectedUpdatedAt'> & {
        files: { path: string; sha256: string }[];
      },
    ): Promise<Omit<SiteDeployResult, 'uploaded'>>;
    onUploading?(done: number, total: number): void;
  },
): Promise<SiteDeployResult> {
  // If two paths have the same bytes, upload under the path that requires text review.
  const bySha = new Map<string, PreparedFile>();
  for (const file of files) {
    const existing = bySha.get(file.sha256);
    if (!existing || (siteTextPath(file.path) && !siteTextPath(existing.path)))
      bySha.set(file.sha256, file);
  }
  let uploaded = 0;
  const upload = async (hashes: readonly string[]) => {
    const queue = [...new Set(hashes)].flatMap((hash) => bySha.get(hash) ?? []);
    let done = 0;
    options.onUploading?.(done, queue.length);
    await eachLimit(queue, options.concurrency ?? 4, async (file) => {
      await options.upload(file);
      uploaded++;
      options.onUpload?.({ path: file.path, sha256: file.sha256, bytes: file.bytes.byteLength });
      options.onUploading?.(++done, queue.length);
    });
  };
  const body = {
    files: files.map(({ path, sha256 }) => ({ path, sha256 })),
    ...(options.spa === undefined ? {} : { spa: options.spa }),
    ...(options.expectedUpdatedAt && { expectedUpdatedAt: options.expectedUpdatedAt }),
    ...(options.note ? { note: options.note } : {}),
    ...(options.access?.length ? { access: options.access } : {}),
  };
  await upload(await options.check([...bySha.keys()]));
  try {
    return { ...(await options.publish(body)), uploaded };
  } catch (error) {
    // A file can vanish between check and publish. Send only those bytes, once.
    const missing = missingHashes(error);
    if (!missing || missing.some((hash) => !bySha.has(hash))) throw error;
    await upload(missing);
    return { ...(await options.publish(body)), uploaded };
  }
}

/** The SDK, CLI and plugin use the same name, audience and permission checks before uploading. */
export function siteTarget(
  {
    name,
    slug,
    access,
    visibility,
    expectedUpdatedAt,
    createOnly,
  }: Pick<
    SitePublishInput,
    'name' | 'slug' | 'access' | 'visibility' | 'expectedUpdatedAt' | 'createOnly'
  >,
  { sites, declarableAccess, canWrite }: Pick<SiteList, 'sites' | 'declarableAccess' | 'canWrite'>,
):
  | { site: Site | undefined; slug: string | undefined }
  | {
      code: 'conflict' | 'invalid_input' | 'forbidden' | 'entitlement_required';
      message: string;
      details?: Record<string, string>;
    } {
  if (!canWrite) return { code: 'forbidden', message: 'Publishing requires page:publish.' };
  const wanted = slug?.trim().toLowerCase();
  const site = wanted
    ? sites.find((s) => s.slug === wanted)
    : sites.find((s) => s.name === name.trim());
  if (site && createOnly)
    return {
      code: 'conflict',
      message: 'That site already exists. Choose a new name or slug.',
      details: { reason: 'site_exists' },
    };
  if (expectedUpdatedAt && expectedUpdatedAt !== site?.updatedAt)
    return {
      code: 'conflict',
      message: 'The site changed. Read it again before publishing.',
      details: { reason: 'site_changed' },
    };
  if (access?.length) {
    if ((visibility ?? site?.visibility) !== 'private')
      return {
        code: 'invalid_input',
        message: 'For member access, publish with visibility: "private"',
        details: { field: 'visibility' },
      };
    if (declarableAccess === null)
      return {
        code: 'entitlement_required',
        message: 'This plan doesn’t include the site member API',
        details: { field: 'access', entitlement: 'sites.api' },
      };
    // Older servers omit declarableAccess and enforce these scopes at deploy time.
    const allowed: readonly string[] | undefined = declarableAccess;
    const denied = allowed && access.find((p) => !allowed.includes(p));
    if (denied) return { code: 'forbidden', message: `This connection lacks ${denied}.` };
  }
  return { site, slug: wanted };
}

/** Check the input before changing anything, then resolve the version and audience to publish. */
export async function preparePublish(
  resource: Sites,
  input: SitePublishInput,
  options?: RequestOptions,
) {
  const { name, slug, files, visibility, createOnly, ...deployOptions } = input;
  // Check the files before creating anything.
  const prepared = await prepare(files, deployOptions.hash, deployOptions.access);
  const target = siteTarget(
    { name, slug, visibility, createOnly, ...deployOptions },
    await resource.list(options),
  );
  if ('code' in target) {
    const ErrorType = {
      conflict: ConflictError,
      forbidden: PermissionError,
      invalid_input: ValidationError,
      entitlement_required: EntitlementError,
    }[target.code];
    throw new ErrorType(target);
  }
  const wanted = target.slug;
  let site = target.site;
  let created = false;
  if (!site) {
    site = await resource.create(
      {
        name,
        ...(wanted ? { slug: wanted } : {}),
        ...(deployOptions.spa === undefined ? {} : { spa: deployOptions.spa }),
        ...(visibility ? { visibility } : {}),
      },
      options,
    );
    created = true;
  } else if (visibility === 'private' && site.visibility !== visibility) {
    // Also narrow access before upload on older servers. Never open the previous private files.
    site = await resource.update(
      site.id,
      { visibility, expectedUpdatedAt: site.updatedAt },
      options,
    );
    if (site.visibility !== 'private') {
      throw new ConflictError({
        code: 'conflict',
        message: 'The site must be private before uploading.',
      });
    }
  }
  return { site, created, prepared, deployOptions };
}

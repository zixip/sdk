/**
 * Static checks on a site's files before deploying: what will quietly break on a hosted site
 * (no server, a CSP that only lets the page talk to itself and the Zixip API). Warnings, not
 * errors: the deploy still goes through. The CLI and `deployDir` print them; agents can call
 * `inspectSiteFiles` on the files they wrote.
 */

export type SiteWarningKind =
  /** A form posts to another server, which the site's CSP blocks. */
  | 'form_external'
  /** A form posts to a path on the site itself, which has no server. */
  | 'form_server'
  /** The page calls `/api/…` or a `.php` script on its own address. */
  | 'server_call'
  /** A pasted Google Tag Manager / gtag snippet. */
  | 'tag_snippet'
  /** A pasted Meta Pixel snippet. */
  | 'meta_pixel'
  /** WordPress's dynamic endpoints (comments, AJAX, REST). */
  | 'wordpress'
  /** Many email addresses or phone numbers in the files: CRM records copied in (ADR-0027). */
  | 'copied_records'
  /** On a site that declares access: code builds HTML from strings (`innerHTML`, …). */
  | 'inner_html';

export interface SiteWarning {
  kind: SiteWarningKind;
  /** The file it was found in. */
  path: string;
  message: string;
}

const TEXT = /\.(html?|m?js)$/i;
const HTML = /\.html?$/i;
/** Data files a page reads, where copied records would sit too. */
const DATA = /\.(json|txt|xml|csv)$/i;
/** Don't scan huge bundles: a regex over 5 MB of minified JS is slow and finds noise. */
const MAX_SCAN_BYTES = 2 * 1024 * 1024;

const attr = (tag: string, name: string) =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
    .exec(tag)
    ?.slice(1)
    .find((v) => v !== undefined);

const isZixip = (host: string) => /(^|\.)zixip\.(com|app|site)$/i.test(host);

function formWarnings(path: string, html: string): SiteWarning[] {
  const out: SiteWarning[] = [];
  for (const [tag] of html.matchAll(/<form\b[^>]*>/gi)) {
    if (/\sdata-zixip-form\b/i.test(tag)) continue;
    const action = attr(tag, 'action')?.trim() ?? '';
    const method = (attr(tag, 'method') ?? 'get').toLowerCase();
    if (/^https?:\/\//i.test(action)) {
      let host = action;
      try {
        host = new URL(action).host;
      } catch {
        // keep the raw action
      }
      if (isZixip(host)) continue;
      out.push({
        kind: 'form_external',
        path,
        message: `A form posts to ${host}, which the site's security policy blocks. Mark it <form data-zixip-form> instead: answers go to your Zixip contacts.`,
      });
    } else if (method === 'post' && action !== '#') {
      out.push({
        kind: 'form_server',
        path,
        message: `A form posts to ${action || 'the page itself'}, but a site has no server. Mark it <form data-zixip-form> instead: answers go to your Zixip contacts.`,
      });
    }
  }
  return out;
}

const CHECKS: { kind: SiteWarningKind; html?: boolean; test: RegExp; message: string }[] = [
  {
    kind: 'tag_snippet',
    html: true,
    test: /googletagmanager\.com\/(gtm\.js|gtag\/js|ns\.html)/i,
    message:
      'The page has a pasted Google Tag Manager or gtag snippet. Its data is blocked unless the site has a container set: remove the snippet and set your container ID instead (--gtm GTM-XXXXXXX, or the site settings). Put Google Analytics inside the container.',
  },
  {
    kind: 'meta_pixel',
    html: true,
    test: /connect\.facebook\.net\/[^"'\s]*\/fbevents\.js/i,
    message:
      'The page has a pasted Meta Pixel. Add the pixel inside your Google Tag Manager container and set the container on the site (--gtm GTM-XXXXXXX) instead.',
  },
  {
    kind: 'wordpress',
    test: /\/wp-json\/|admin-ajax\.php|wp-comments-post\.php|xmlrpc\.php/i,
    message:
      "The page calls WordPress's server (REST API, AJAX or comments), which a static copy doesn't have: comments, search and plugin forms won't work. Use <form data-zixip-form> for forms.",
  },
  {
    kind: 'server_call',
    test: /\b(fetch|axios\.(get|post|put|delete)|\.open)\(\s*["'`](\/api\/|[^"'`\s]*\.php\b)/i,
    message:
      'The code calls a server route on its own address (/api/… or a .php script), but a site has no server. For leads, use Zixip.forSite().leads.capture(…).',
  },
];

/** This many distinct addresses or numbers across a version's files look like copied records. */
const COPIED_RECORDS_MIN = 20;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi;
/** `logo@2x.png`, `chunk@1.2.js`: file names, not addresses. */
const FILE_EXT_RE =
  /\.(?:png|jpe?g|webp|gif|svg|avif|ico|bmp|tiff?|heic|js|mjs|cjs|ts|map|css|json|html?|xml|txt|woff2?|ttf|otf|eot|mp4|webm|mp3|wav|ogg|pdf|zip|wasm)$/i;
/** `tel:` links and international numbers (`+57 300 123 4567`). */
const PHONE_RE = /tel:\+?[\d\s().-]{7,20}|\+\d{1,3}[\s.-]?\(?\d{2,4}\)?(?:[\s.-]?\d{2,4}){2,3}/g;
/** Code that turns a string into markup. */
const INNER_HTML_RE =
  /\.(?:innerHTML|outerHTML)\s*\+?=|\binsertAdjacentHTML\s*\(|\bdocument\.write(?:ln)?\s*\(/;

/** Adds the text's new email addresses and phone numbers to the sets; returns how many. */
function countRecords(text: string, emails: Set<string>, phones: Set<string>): number {
  let added = 0;
  for (const [match] of text.matchAll(EMAIL_RE)) {
    const email = match.toLowerCase();
    if (FILE_EXT_RE.test(email) || emails.has(email)) continue;
    emails.add(email);
    added++;
  }
  for (const [match] of text.matchAll(PHONE_RE)) {
    const digits = match.replace(/\D/g, '');
    if (digits.length < 7 || phones.has(digits)) continue;
    phones.add(digits);
    added++;
  }
  return added;
}

export interface InspectOptions {
  /**
   * The version declares access (`deploy … access`): its code acts as the member, so code that
   * builds HTML from strings is worth a warning (names in the CRM are written by strangers).
   */
  access?: boolean;
}

/** What will break on a hosted site, file by file (one warning per kind per file). */
export function inspectSiteFiles(
  files: readonly { path: string; content: Uint8Array | string }[],
  options: InspectOptions = {},
): SiteWarning[] {
  const warnings: SiteWarning[] = [];
  const emails = new Set<string>();
  const phones = new Set<string>();
  let mostRecords = { path: '', count: 0 };
  const decoder = new TextDecoder();
  for (const file of files) {
    const code = TEXT.test(file.path);
    if (!code && !DATA.test(file.path)) continue;
    const size = typeof file.content === 'string' ? file.content.length : file.content.byteLength;
    if (size > MAX_SCAN_BYTES) continue;
    const text = typeof file.content === 'string' ? file.content : decoder.decode(file.content);
    const count = countRecords(text, emails, phones);
    if (count > mostRecords.count) mostRecords = { path: file.path, count };
    if (!code) continue;
    const html = HTML.test(file.path);
    const seen = new Set<SiteWarningKind>();
    const add = (w: SiteWarning) => {
      if (seen.has(w.kind)) return;
      seen.add(w.kind);
      warnings.push(w);
    };
    if (html) for (const w of formWarnings(file.path, text)) add(w);
    for (const check of CHECKS) {
      if (check.html && !html) continue;
      if (check.test.test(text)) add({ kind: check.kind, path: file.path, message: check.message });
    }
    if (options.access && INNER_HTML_RE.test(text)) {
      add({
        kind: 'inner_html',
        path: file.path,
        message:
          'The code builds HTML from strings (innerHTML, insertAdjacentHTML or document.write). Names and messages in your contacts are written by strangers, so render records with data-zixip-field (Zixip.attachData) or textContent instead.',
      });
    }
  }
  if (emails.size >= COPIED_RECORDS_MIN || phones.size >= COPIED_RECORDS_MIN) {
    warnings.push({
      kind: 'copied_records',
      path: mostRecords.path,
      message: `The files hold ${emails.size} email addresses and ${phones.size} phone numbers: this looks like copied CRM data. Copies go stale, every visitor sees them whatever their role, and they stay in the version history. Read records live instead: a private site deployed with access ['lead:read'] and Zixip.attachData() or Zixip.forSite().contacts.list().`,
    });
  }
  return warnings;
}

/** File types that mean server code: a site can't run them. */
export const SERVER_FILE = /\.(php|phtml|py|rb|pl|cgi|asp|aspx|jsp|cfm|go|rs|java)$/i;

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
  | 'wordpress';

export interface SiteWarning {
  kind: SiteWarningKind;
  /** The file it was found in. */
  path: string;
  message: string;
}

const TEXT = /\.(html?|m?js)$/i;
const HTML = /\.html?$/i;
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

/** What will break on a hosted site, file by file (one warning per kind per file). */
export function inspectSiteFiles(
  files: readonly { path: string; content: Uint8Array | string }[],
): SiteWarning[] {
  const warnings: SiteWarning[] = [];
  const decoder = new TextDecoder();
  for (const file of files) {
    if (!TEXT.test(file.path)) continue;
    const size = typeof file.content === 'string' ? file.content.length : file.content.byteLength;
    if (size > MAX_SCAN_BYTES) continue;
    const text = typeof file.content === 'string' ? file.content : decoder.decode(file.content);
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
  }
  return warnings;
}

/** File types that mean server code: a site can't run them. */
export const SERVER_FILE = /\.(php|phtml|py|rb|pl|cgi|asp|aspx|jsp|cfm|go|rs|java)$/i;

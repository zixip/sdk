/**
 * Static checks on a site's files before deploying: what will quietly break on a hosted site
 * (no server, a CSP that only lets the page talk to itself and the Zixip API). Warnings, not
 * errors: the deploy still goes through. The CLI and `deployDir` print them; agents can call
 * `inspectSiteFiles` on the files they wrote.
 */
export type SiteWarningKind = 
/** A form posts to another server, which the site's CSP blocks. */
'form_external'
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
/** What will break on a hosted site, file by file (one warning per kind per file). */
export declare function inspectSiteFiles(files: readonly {
    path: string;
    content: Uint8Array | string;
}[]): SiteWarning[];
/** File types that mean server code: a site can't run them. */
export declare const SERVER_FILE: RegExp;

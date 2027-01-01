/** What a site may hold. Checked by the API on every deploy; the SDK checks them first. */
export declare const SITE_LIMITS: {
    /** Files per version. */
    readonly files: 200;
    /** Bytes per file (5 MB). */
    readonly fileBytes: number;
    /** Bytes per version (25 MB). */
    readonly versionBytes: number;
    /** Characters per path. */
    readonly pathLength: 200;
};
/** File extensions a site may serve, with the content type each is served as. */
export declare const SITE_FILE_TYPES: Readonly<Record<string, string>>;
/** Whether deploying these bytes at this path requires text content review. */
export declare function siteTextPath(filePath: string): boolean;
/**
 * A file's path as the site serves it (`assets/app.js`; a leading `./` or `/` is dropped), or
 * null when the API would refuse it: `..`, hidden files, characters other than letters, digits,
 * `.`, `_`, `-`, or a type a site can't serve (see {@link SITE_FILE_TYPES}).
 */
export declare function sitePath(raw: string): string | null;
/** SHA-256 of `bytes` as hex, with WebCrypto. */
export declare function sha256Hex(bytes: Uint8Array): Promise<string>;

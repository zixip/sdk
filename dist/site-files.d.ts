/** Checks shared by the SDK publisher, CLI and hosted site's API. */
import { ValidationError } from './errors.ts';
import { type RequestOptions } from './http.ts';
import { sha256Hex, SITE_LIMITS, SITE_FILE_TYPES, sitePath } from './site-rules.ts';
import type { Site, Sites, SiteList, SitePublishInput, SiteFiles, PreparedFile, SiteDeployOptions, SiteDeployResult } from './resources/sites.ts';
export { sha256Hex, SITE_LIMITS, SITE_FILE_TYPES, sitePath, ValidationError };
export type { PreparedFile };
export declare function prepare(files: SiteFiles, hash?: (bytes: Uint8Array) => Promise<string>, access?: readonly string[]): Promise<PreparedFile[]>;
/** What the strict CSP of a site that declares access would block (ADR-0027 §8). */
export interface StrictProblem {
    /** 1-based line in the file. */
    line: number;
    problem: 'inline_script' | 'inline_handler' | 'javascript_url' | 'external_script';
    /** For `external_script`: the script's host. */
    host?: string;
}
/**
 * What in a file the strict CSP of a site that declares access would block, so the deploy can
 * name the file and line (ADR-0027 §8): `<script>` without `src` (except data blocks such as
 * JSON-LD), `on*=` handlers, `javascript:` URLs, and `<script src>` on another host. Read from
 * every file's text as uploaded, since a deploy may serve any file under an `.html` path.
 */
export declare function strictScriptProblems(text: string | null): StrictProblem[];
/**
 * A file's bytes as a browser would read them if they were served as text: UTF-16 when they start
 * with its byte-order mark, else UTF-8 (bad sequences become U+FFFD, as browsers show them). Read
 * whatever path a file was uploaded under: the bytes are stored once per org and a deploy can serve
 * them under any path, so `logo.png` today can be `index.html` tomorrow.
 */
export declare function decodeSiteText(bytes: Uint8Array): string;
export declare function siteCredentialError(path: string, text: string | null): {
    message: string;
    details: {
        field: string;
        reason: string;
        path?: string | undefined;
    };
} | null;
/** Reject a credential in the filename before a diagnostic can repeat it. */
export declare function checkSiteFilename(path: string): void;
/** Check the same served text as the API before creating a site or changing its visibility. */
export declare function siteFileError(files: readonly {
    path: string;
    bytes: Uint8Array;
}[], strict: boolean): {
    message: string;
    details: {
        field: string;
        reason: string;
        path?: string | undefined;
    };
} | {
    message: string;
    details: {
        field: string;
        reason: string;
        problems: {
            /** 1-based line in the file. */
            line: number;
            problem: 'inline_script' | 'inline_handler' | 'javascript_url' | 'external_script';
            /** For `external_script`: the script's host. */
            host?: string;
            path: string;
        }[];
    };
} | null;
/** Only a validation error naming missing files may retry a publish. */
export declare function missingHashes(error: unknown): string[] | null;
/** The same incremental publish for the SDK and signed-in dashboard, each using its own transport. */
export declare function publishPrepared(files: readonly PreparedFile[], options: SiteDeployOptions & {
    check(hashes: string[]): Promise<string[]>;
    upload(file: PreparedFile): Promise<unknown>;
    publish(body: Pick<SiteDeployOptions, 'spa' | 'note' | 'access' | 'expectedUpdatedAt'> & {
        files: {
            path: string;
            sha256: string;
        }[];
    }): Promise<Omit<SiteDeployResult, 'uploaded'>>;
    onUploading?(done: number, total: number): void;
}): Promise<SiteDeployResult>;
/** The SDK, CLI and plugin use the same name, audience and permission checks before uploading. */
export declare function siteTarget({ name, slug, access, visibility, expectedUpdatedAt, createOnly, }: Pick<SitePublishInput, 'name' | 'slug' | 'access' | 'visibility' | 'expectedUpdatedAt' | 'createOnly'>, { sites, declarableAccess, canWrite }: Pick<SiteList, 'sites' | 'declarableAccess' | 'canWrite'>): {
    site: Site | undefined;
    slug: string | undefined;
} | {
    code: 'conflict' | 'invalid_input' | 'forbidden' | 'entitlement_required';
    message: string;
    details?: Record<string, string>;
};
/** Check the input before changing anything, then resolve the version and audience to publish. */
export declare function preparePublish(resource: Sites, input: SitePublishInput, options?: RequestOptions): Promise<{
    site: Site;
    created: boolean;
    prepared: PreparedFile[];
    deployOptions: {
        expectedUpdatedAt?: import("./types.ts").IsoDateTime;
        spa?: boolean;
        note?: string;
        access?: import("./types.ts").Permission[];
        concurrency?: number;
        onUpload?: (file: {
            path: string;
            sha256: string;
            bytes: number;
        }) => void;
        hash?: (bytes: Uint8Array) => Promise<string>;
    };
}>;

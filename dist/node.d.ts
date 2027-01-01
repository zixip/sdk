import type { Zixip } from './client.ts';
import type { RequestOptions } from './http.ts';
import { type SiteWarning } from './inspect.ts';
import { type SiteDeployOptions, type SitePublishResult, type SiteVisibility } from './resources/sites.ts';
export { inspectSiteFiles, type SiteWarning, type SiteWarningKind } from './inspect.ts';
export { decodeSiteText, strictScriptProblems, siteCredentialError, siteFileError, siteTarget, type StrictProblem, } from './site-files.ts';
export interface ReadSiteDirOptions {
    /**
     * Leave out files of types a site can't serve (`README.md`, `.wasm`, ...) instead of failing.
     * They're listed in `skipped`.
     */
    skipUnsupported?: boolean;
    /** Leave out more paths (relative, `/`-separated). Hidden files and `node_modules` always are. */
    ignore?: (path: string) => boolean;
}
export interface SiteDirFiles {
    files: {
        path: string;
        content: Uint8Array;
    }[];
    /** Files left out because a site can't serve their type (`skipUnsupported`). */
    skipped: string[];
    bytes: number;
}
export interface DeployDirOptions extends ReadSiteDirOptions, Omit<SiteDeployOptions, 'hash'> {
    /** The site's subdomain: deploys to the workspace's site with it, or creates one. */
    site: string;
    /** The site's name when it's created (default: the slug). */
    name?: string;
    /**
     * Who can open it. Set before the files go up (`sites.publish`), so a site turning private
     * never serves them to everyone. Omitted: a new site is public, an existing one keeps its own.
     */
    visibility?: SiteVisibility;
}
export interface DeployDirResult extends SitePublishResult {
    /** Files left out because a site can't serve their type (`skipUnsupported`). */
    skipped: string[];
    /** What will likely break on the hosted site (forms posting elsewhere, server calls…). */
    warnings: SiteWarning[];
}
/** SHA-256 with `node:crypto`. */
export declare function nodeSha256(bytes: Uint8Array): Promise<string>;
/** Where builds write a static site, in the order they're tried. */
export declare const BUILD_DIRS: readonly ['dist', 'out', 'build', '_site', 'dist/client', 'build/client', '.output/public', 'www', 'site', 'public'];
/**
 * The folder to deploy: `dir` when it has an `index.html`, else the first build folder under it
 * that has one (`dist`, `out`, `build`…; `public` only outside a package with a build step,
 * where it holds a template, not the site). Throws a `ValidationError` that says how to get a
 * static build when there's none.
 */
export declare function findSiteDir(dir: string): Promise<{
    dir: string;
    detected: boolean;
}>;
/**
 * Reads every file under `dir` (hidden files and `node_modules` left out, symlinks not followed)
 * and checks it against the site limits: 200 files, 5 MB each, 25 MB in all, web file types,
 * an `index.html` at the root. Throws a `ValidationError` that names what to fix.
 */
export declare function readSiteDir(dir: string, options?: ReadSiteDirOptions): Promise<SiteDirFiles>;
/**
 * Deploys a folder as the site `options.site` (created if the workspace has none with that
 * slug): reads and checks it, uploads only the files the workspace doesn't have, publishes.
 * @example
 * const { url, deploy } = await deployDir(zixip, 'dist', { site: 'cafeluna', spa: true });
 */
export declare function deployDir(zixip: Zixip, dir: string, options: DeployDirOptions, requestOptions?: RequestOptions): Promise<DeployDirResult>;

import { type MetaDocument, type ZixipOptions } from './base.ts';
export type ForSiteOptions = Omit<ZixipOptions, 'apiKey' | 'baseUrl' | 'brand' | 'siteAccess' | 'siteVersion'> & {
    document?: MetaDocument;
};
/** The site's identity and member headers come from Zixip, including for untyped callers. */
export declare function checkSiteOptions(options: {
    apiKey?: string | undefined;
    headers?: Record<string, string> | undefined;
}): void;
export declare function siteClientOptions({ document, ...options }: ForSiteOptions): ZixipOptions | null;

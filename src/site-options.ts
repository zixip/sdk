import { type MetaDocument, type ZixipOptions, siteMeta } from './base.ts';

export type ForSiteOptions = Omit<
  ZixipOptions,
  'apiKey' | 'baseUrl' | 'brand' | 'siteAccess' | 'siteVersion'
> & { document?: MetaDocument };

/** The site's identity and member headers come from Zixip, including for untyped callers. */
export function checkSiteOptions(options: {
  apiKey?: string | undefined;
  headers?: Record<string, string> | undefined;
}) {
  if (
    options.apiKey ||
    Object.keys(options.headers ?? {}).some((k) =>
      /^(authorization|cookie|x-zixip-(sdk|version))$/i.test(k),
    )
  ) {
    throw new TypeError('Use site sign-in without keys or reserved headers');
  }
}

export function siteClientOptions({ document, ...options }: ForSiteOptions): ZixipOptions | null {
  const meta = siteMeta(document);
  if (!meta) return null;
  checkSiteOptions(options);
  const member = meta.access.length > 0;
  return {
    ...options,
    baseUrl: meta.apiUrl,
    credentials: 'same-origin',
    orgId: member ? undefined : options.orgId,
    siteAccess: member ? meta.access : undefined,
    siteVersion: member ? meta.version : undefined,
  };
}

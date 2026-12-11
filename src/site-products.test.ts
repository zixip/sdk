import { describe, expect, test } from 'bun:test';
import { type SiteProduct, siteProducts } from './site-products.ts';

const product = (over: Partial<SiteProduct>): SiteProduct => ({
  id: crypto.randomUUID(),
  sku: null,
  name: 'Item',
  description: '',
  price: 1,
  currency: 'USD',
  priceText: '$1',
  category: '',
  tags: [],
  image: null,
  url: null,
  available: true,
  attributes: {},
  ...over,
});

const ITEMS = [
  product({ name: 'Cold brew', sku: 'CB-1L', category: 'Coffee', tags: ['cold'] }),
  product({ name: 'Espresso', category: 'Coffee', available: false }),
  product({ name: 'Croissant', category: 'Bakery' }),
];

function fakeFetch(calls: string[]): typeof fetch {
  return (async (url: string | URL | Request) => {
    calls.push(url instanceof Request ? url.url : url.toString());
    return Response.json({ products: ITEMS });
  }) as typeof fetch;
}

describe('siteProducts', () => {
  test('reads the site’s own /_zixip/products and filters', async () => {
    const calls: string[] = [];
    const origin = 'https://cafe.zixip.app';
    const all = await siteProducts({ origin, fetch: fakeFetch(calls) });
    expect(calls).toEqual(['https://cafe.zixip.app/_zixip/products']);
    expect(all).toHaveLength(3);
    const names = async (params: Parameters<typeof siteProducts>[0]) =>
      (await siteProducts({ origin, fetch: fakeFetch([]), ...params })).map((p) => p.name);
    expect(await names({ category: 'Coffee' })).toEqual(['Cold brew', 'Espresso']);
    expect(await names({ category: 'Coffee', available: true })).toEqual(['Cold brew']);
    expect(await names({ tags: ['cold'] })).toEqual(['Cold brew']);
    expect(await names({ q: 'cb-1l' })).toEqual(['Cold brew']);
  });

  test('fails clearly without an origin or on an error', async () => {
    const failure = (params: Parameters<typeof siteProducts>[0]) =>
      siteProducts(params).then(
        () => '',
        (error: unknown) => String(error),
      );
    expect(await failure({ fetch: fakeFetch([]) })).toContain('no origin');
    const failing = (async () => new Response('', { status: 403 })) as unknown as typeof fetch;
    expect(await failure({ origin: 'https://x.zixip.app', fetch: failing })).toContain('403');
  });
});

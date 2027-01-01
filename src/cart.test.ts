/**
 * The site cart (src/cart.ts) without a page: adding by SKU and variant from the live feed,
 * quantities, and the quote and checkout requests it sends (prices are always the API's).
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { addToCart, cartCheckout, cartItems, cartQuote, clearCart, setCartQty } from './cart.ts';

const ORIGIN = 'https://luna.zixip.app';
const API = 'https://app.zixip.com/api';
const TEE = '01a25936-56dd-792f-9c3c-d56f9298c4f1';
const M = '01a25938-9ad5-78a1-830b-606ffa4b72d3';
const S = '01a25938-9ad4-7e1b-bf27-2a4302d446c9';
const MUG = '01a25938-9ae5-7569-9f13-8530de2fe660';

const feed = {
  products: [
    {
      id: TEE,
      sku: 'TEE',
      name: 'T-shirt',
      available: true,
      tags: [],
      attributes: {},
      priceText: 'From $20',
      variants: [
        {
          id: S,
          name: 'S',
          sku: 'TEE-S',
          options: { Size: 'S' },
          price: 20,
          priceText: '$20',
          available: false,
        },
        {
          id: M,
          name: 'M',
          sku: 'TEE-M',
          options: { Size: 'M' },
          price: 22,
          priceText: '$22',
          available: true,
        },
      ],
    },
    {
      id: MUG,
      sku: 'MUG',
      name: 'Mug',
      available: true,
      tags: [],
      attributes: {},
      priceText: '$10',
    },
  ],
};

const sent: { url: string; body: unknown }[] = [];
const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
  sent.push({ url, body });
  const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });
  if (url === `${ORIGIN}/_zixip/products`) return json(feed);
  if (url.endsWith('/shop/site/quote'))
    return json({ quote: { total: { amount: 42, text: '$42' } } });
  if (url.endsWith('/shop/site/checkout')) {
    return json({
      order: { number: 7, online: true, url: 'https://checkout.stripe.com/c/pay/cs_1' },
    });
  }
  return new Response('{}', { status: 404 });
}) as typeof fetch;

const realLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
beforeAll(() => {
  Object.defineProperty(globalThis, 'location', {
    value: { origin: ORIGIN, href: `${ORIGIN}/shop#top` },
    configurable: true,
  });
});
afterAll(() => {
  if (realLocation) Object.defineProperty(globalThis, 'location', realLocation);
  else Reflect.deleteProperty(globalThis, 'location');
});

describe('cart', () => {
  test('adds by SKU and variant, never what isn’t for sale', async () => {
    clearCart();
    const options = { fetch: fakeFetch, apiUrl: API };
    expect(await addToCart('tee', { ...options, variant: 'm' })).toBe(true);
    expect(await addToCart('TEE', { ...options, variant: M, qty: 2 })).toBe(true);
    // A sold-out variant, a product with variants but none chosen, an unknown SKU.
    expect(await addToCart('TEE', { ...options, variant: 'S' })).toBe(false);
    expect(await addToCart('TEE', options)).toBe(false);
    expect(await addToCart('NOPE', options)).toBe(false);
    expect(await addToCart(MUG, { ...options, qty: 500 })).toBe(true);
    expect(cartItems()).toEqual([
      { productId: TEE, variantId: M, qty: 3 },
      { productId: MUG, qty: 99 },
    ]);
    setCartQty(MUG, undefined, 0);
    expect(cartItems()).toEqual([{ productId: TEE, variantId: M, qty: 3 }]);
  });

  test('quotes and checks out through the API, then empties', async () => {
    clearCart();
    const options = { fetch: fakeFetch, apiUrl: API };
    await addToCart(TEE, { ...options, variant: M, qty: 3 });
    expect((await cartQuote({ ...options, coupon: 'SPRING' })).total.text).toBe('$42');
    expect(sent.at(-1)).toEqual({
      url: `${API}/shop/site/quote`,
      body: { lines: [{ productId: TEE, variantId: M, qty: 3 }], coupon: 'SPRING' },
    });
    const order = await cartCheckout({ ...options, pay: true, navigate: false });
    expect(order).toEqual({
      number: 7,
      online: true,
      url: 'https://checkout.stripe.com/c/pay/cs_1',
    });
    expect(sent.at(-1)?.body).toMatchObject({
      lines: [{ productId: TEE, variantId: M, qty: 3 }],
      pay: true,
      returnUrl: `${ORIGIN}/shop`,
    });
    expect(cartItems()).toEqual([]);
  });
});

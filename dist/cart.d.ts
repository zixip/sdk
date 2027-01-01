/** One line in the cart: what's kept in the browser. */
export interface CartItem {
    productId: string;
    variantId?: string;
    qty: number;
}
/** A line as the cart shows it, from the live feed. */
export interface CartLine extends CartItem {
    name: string;
    variant: string | null;
    priceText: string;
    available: boolean;
}
/** How the workspace sells (`GET /shop/site`). */
export interface CartSetup {
    pay: 'also' | 'only' | null;
    handover: 'whatsapp' | 'sms' | 'link' | 'email' | null;
    open: boolean;
    delivery: {
        fee: number;
        feeText: string;
        currency: string;
        note: string;
    } | null;
    pickup: {
        note: string;
    } | null;
    coupons: boolean;
    customerAccounts?: boolean;
    locale: 'en' | 'es';
}
export interface CartQuote {
    currency: string;
    lines: {
        productId: string;
        variantId: string | null;
        name: string;
        qty: number;
        totalText: string;
    }[];
    subtotal: {
        amount: number;
        text: string;
    };
    discount: {
        amount: number;
        text: string;
    };
    delivery: {
        amount: number;
        text: string;
    };
    total: {
        amount: number;
        text: string;
    };
    fulfilment: 'none' | 'delivery' | 'pickup';
    coupon: string | null;
    payable: boolean;
}
/** Why the API refused a quote or checkout (`zixip:error` detail too). */
export type CartProblem = 'empty' | 'stock' | 'contact' | 'closed' | 'error' | 'coupon' | 'address' | 'fulfilment' | 'payment';
export interface CartCheckoutInput {
    /** Set false for a guest who skips the optional save link. */
    offerAccount?: boolean;
    name?: string;
    phone?: string;
    email?: string;
    note?: string;
    address?: string;
    fulfilment?: 'delivery' | 'pickup';
    coupon?: string;
    /** Pay online on the seller's Stripe (when the shop takes payments). */
    pay?: boolean;
    /** Where the buyer comes back to (default this page). */
    returnUrl?: string;
}
export interface CartOrder {
    number: number;
    online: boolean;
    url: string | null;
    /** If present, offer a separate save link. Never store the invitation or append it to checkout. */
    accountUrl?: string;
}
interface Options {
    /** The API base (default: the site's `<meta name="zixip-api">`). */
    apiUrl?: string;
    fetch?: typeof fetch;
}
/** The cart's lines. */
export declare function cartItems(): CartItem[];
/** Empties the cart. */
export declare function clearCart(): void;
/**
 * Adds a product (by SKU or id; with variants, `variant` by id, SKU or name). Answers false when
 * it isn't sold now or the variant is missing.
 */
export declare function addToCart(product: string, options?: {
    variant?: string;
    qty?: number;
} & Options): Promise<boolean>;
/** Sets a line's quantity (0 removes it). */
export declare function setCartQty(productId: string, variantId: string | undefined, qty: number): void;
/** How the workspace sells: online payment, hand-over, delivery, pickup, coupons. */
export declare function cartSetup(options?: Options): Promise<CartSetup>;
/** What the cart costs now (the API's prices, the coupon and delivery). */
export declare function cartQuote(input?: {
    coupon?: string;
    fulfilment?: 'delivery' | 'pickup';
} & Options): Promise<CartQuote>;
/**
 * Places the order and goes where it leads: the seller's Stripe checkout (`pay: true`), the
 * hand-over link, or back here. The cart empties once the order is placed. Throws an error with
 * `reason` (a {@link CartProblem}) when the order can't be taken.
 */
export declare function cartCheckout(input?: CartCheckoutInput & Options & {
    navigate?: boolean;
}): Promise<CartOrder>;
/**
 * Sets up the page: `[data-zixip-add]` buttons, `[data-zixip-cart-count]`, `select[data-zixip-variant]`
 * and every `[data-zixip-cart]`. The core calls it by itself when the page has any of them.
 */
export declare function attachCart(options?: Options): Promise<void>;
export {};

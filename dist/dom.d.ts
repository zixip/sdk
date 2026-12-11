/** Building plain HTML in the browser modules (booking, cart): one element with its attributes. */
export declare function el<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Record<string, string>, text?: string): HTMLElementTagNameMap[K];

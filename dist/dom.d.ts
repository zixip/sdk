/** Zero-specificity defaults for widgets. A host page can override them with its own styles. */
export declare function controlStyles(root: string): string;
/** Building plain HTML in the browser modules (booking, cart): one element with its attributes. */
export declare function el<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Record<string, string>, text?: string): HTMLElementTagNameMap[K];
export declare function formText(form: HTMLFormElement): (key: string) => string;
export declare const saveLabel: (lang: 'en' | 'es') => "Guardar en mi cuenta" | "Save to my account";
/** One-record invitation only. Verification happens on the app, never inside site HTML. */
export declare function saveToAccount(href: string, lang: 'en' | 'es'): HTMLAnchorElement;

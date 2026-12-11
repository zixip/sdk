/**
 * Wires plain HTML forms on any website to the CRM, with a publishable key:
 *
 *   <form data-zixip-form data-zixip-tags="landing">
 *     <input name="name"> <input name="email" type="email" required>
 *     <textarea name="message"></textarea> <button>Send</button>
 *   </form>
 *   <script src="/_zixip/sdk.js"></script>   (a Zixip-hosted site; elsewhere https://app.zixip.com/api/sdk.js)
 *   <script>Zixip.attachForms({ publishableKey: 'zx_pub_…' })</script>
 *
 * On a Zixip-hosted site no key is needed: `Zixip.attachForms()` reads the page's
 * `<meta name="zixip-api">` and the site's own origin is its credential.
 *
 * Fields named `name`, `email`, `phone`, `company` and `message` fill the contact, and so do
 * `job_title`, `website`, `address`, `city`, `region`, `postal_code`, `country`, `birthday`
 * (YYYY-MM-DD, what a date input sends), `language` and a social network's name (`instagram`,
 * `linkedin`, `facebook`, `x`, `tiktok`, `youtube`, `telegram`); `tags` (comma separated) adds tags; a checked `consent` box sends its label as the consent text; a checked
 * `newsletter` box subscribes them to the workspace's newsletters (its label is what they agreed to); anything else
 * goes to the timeline as an answer, labelled by its `<label>` (or name). `<input type="file">`
 * sends its file (kept privately; up to 3 per form), and `<input name="signature"
 * data-zixip-signature>` is a signature: typed, or drawn on the pad the `signature` module adds
 * (ADR-0023). A hidden honeypot is
 * added for bots. On success the form resets and shows `data-zixip-success` (or a default line);
 * on failure it shows `data-zixip-error`. Events `zixip:success` / `zixip:error` fire on the form.
 * Only browser APIs; does nothing outside a browser. ESM: `import { attachForms } from
 * '@zixip/sdk/forms'` (its own entry, so server code never needs the DOM types); the `<script>`
 * build has it as `Zixip.attachForms`.
 */
import { type ZixipOptions } from './base.ts';
import type { Zixip } from './client.ts';
import { type CaptureInput, type CaptureResult } from './resources/leads.ts';
export interface AttachFormOptions {
    /**
     * A publishable key (`zx_pub_…`). Or pass `client`. Neither on a Zixip-hosted site: the page's
     * meta tags configure the client ({@link Zixip.forSite}).
     */
    publishableKey?: string;
    /** A client to send with (its key must have `lead:capture`): only `leads.capture` is used. */
    client?: Pick<Zixip, 'leads'>;
    /** Other client options (`baseUrl`, `brand`, …) when `publishableKey` or the site is used. */
    clientOptions?: Omit<ZixipOptions, 'apiKey'>;
    /** The form's name on the timeline. Default: `data-zixip-name`, else the page title. */
    form?: string;
    /** Tags for every lead from this form (merged with `data-zixip-tags`). */
    tags?: string[];
    /** Book a follow-up for new people. Default true. */
    followUp?: boolean;
    /** Called after a lead is saved. Return false to keep the form as it is. */
    onSuccess?: (result: CaptureResult, form: HTMLFormElement) => void | false;
    onError?: (error: unknown, form: HTMLFormElement) => void;
}
/** What a form holds, as a capture. */
export declare function readForm(form: HTMLFormElement, options?: AttachFormOptions): CaptureInput;
/**
 * Sends `form` to the CRM on submit. Returns a function that detaches it.
 * @example Zixip.attachForm(document.querySelector('#contact'), { publishableKey: 'zx_pub_…' });
 */
export declare function attachForm(form: HTMLFormElement, options?: AttachFormOptions): () => void;
/**
 * Attaches every `<form data-zixip-form>` on the page (now, or once the page has loaded).
 * @example Zixip.attachForms({ publishableKey: 'zx_pub_…' });
 * @example Zixip.attachForms(); // on a Zixip-hosted site
 */
export declare function attachForms(options?: AttachFormOptions, selector?: string): void;

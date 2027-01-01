import { type ZixipOptions } from './base.ts';
import type { Zixip } from './client.ts';
import type { CaptureInput, CaptureResult } from './resources/leads.ts';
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

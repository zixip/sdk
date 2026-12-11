/**
 * Lead capture: what a website's contact form calls. Works with a **publishable key**
 * (`zx_pub_…`), which can only add leads, so it's safe in a public page's source; secret keys
 * with `lead:write` can call it too. The person lands in Contacts (matched by email, then phone),
 * with their message and answers on the timeline, and a follow-up for whoever made the key.
 */
import type { RequestOptions } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { ContactProfile, Lead } from './contacts.ts';

export interface CaptureInput {
  name?: string;
  /** An email or a phone is required. */
  email?: string;
  phone?: string;
  company?: string;
  /**
   * More about them for the contact's profile: fills only what the contact doesn't have yet. A
   * value that isn't valid (a birthday not as YYYY-MM-DD) is left out; the lead is still saved.
   */
  profile?: Partial<ContactProfile>;
  /** What they wrote; kept on their timeline as a note. */
  message?: string;
  /** Up to 5, added to the contact's tags (lower-cased). */
  tags?: string[];
  /** Any other answers, by label (up to 30): `{ Budget: '$5k' }`. */
  fields?: Record<string, string>;
  /** The form's name on the timeline ("Website" by default). */
  form?: string;
  /** The page the form is on. The form helper fills it in. */
  pageUrl?: string;
  /** The consent sentence the person ticked, if the form asks. */
  consentText?: string;
  /**
   * The newsletter checkbox's wording, when the person ticked it: subscribes them to the
   * workspace's newsletters. Send it only when they did.
   */
  newsletter?: string;
  /** Book a follow-up (tomorrow) when someone new writes in. Default true. */
  followUp?: boolean;
  /** The honeypot: a hidden field people leave empty. Filled in, the lead is dropped silently. */
  _hp?: string;
  /**
   * Files sent with it (up to 3; images, PDFs, Word/PowerPoint/Excel, text, CSV), each named by
   * its question. Kept privately; the team downloads them from Zixip. The plan sets the largest
   * size. The form helper fills this from `<input type="file">`.
   */
  files?: CaptureFile[];
  /**
   * Signatures (up to 2): drawn (`strokes`, what the `signature` browser module records) or the
   * typed name, with the text the person agreed to by signing.
   */
  signatures?: CaptureSignature[];
}

export interface CaptureFile {
  /** The question ("Your CV"). */
  label: string;
  /** The file (a `File` keeps its name). */
  file: Blob;
  /** The name when `file` is a plain Blob. */
  name?: string;
}

export interface CaptureSignature {
  label: string;
  /** The typed name ('' when drawn). */
  name?: string;
  /** `M x y L x y …` in a 600×200 box. */
  strokes?: string;
  /** What signing agrees to (the waiver, the terms); up to 4,000 characters. */
  agreement?: string;
}

export type CaptureResult =
  | { accepted: true }
  | {
      /** These details are returned only to callers with lead:read. */
      /** Null when the honeypot caught a bot. */
      contactId: string | null;
      /** A new contact (false: someone already in the CRM wrote again). */
      created: boolean;
      /** The follow-up booked for a new contact. */
      followUpId: string | null;
    };

/** `zixip.leads`. */
/** A form message or contact exchange from one of the workspace's pages, with who sent it. */
export interface InboxLead extends Lead {
  contact: { id: string; name: string; email: string | null; phone: string | null } | null;
}

export class Leads extends APIResource {
  /**
   * The newest form messages and contact exchanges across every page (the dashboard's inbox),
   * newest first. `limit` 1–100 (default 20). Needs `lead:read`.
   * @example const latest = await zixip.leads.list({ limit: 50 });
   */
  async list(params: { limit?: number } = {}, options?: RequestOptions): Promise<InboxLead[]> {
    const res = await this.getJson<{ leads: InboxLead[] }>('/leads', params, options);
    return res.leads;
  }

  /**
   * Adds a lead from a website form (`POST /capture`, the key's own workspace: no org lookup).
   * Rate limited per visitor; a key locked to websites only works from those sites' pages.
   * @example
   * const zixip = new Zixip({ apiKey: 'zx_pub_…' });
   * await zixip.leads.capture({ name: 'Ana', email: 'ana@example.com', message: 'Hi!' });
   */
  async capture(input: CaptureInput, options?: RequestOptions): Promise<CaptureResult> {
    const { files = [], ...rest } = input;
    // With files: multipart, the rest as JSON in `payload` and one `file:{label}` part per file.
    let send: { body: CaptureInput } | { rawBody: FormData } = { body: rest };
    if (files.length > 0) {
      const form = new FormData();
      form.set('payload', JSON.stringify(rest));
      for (const f of files) {
        const name =
          f.name ?? ('name' in f.file && typeof f.file.name === 'string' ? f.file.name : 'file');
        form.append(`file:${f.label}`, f.file, name);
      }
      send = { rawBody: form };
    }
    const res = await this.core.http.request<{ capture: CaptureResult }>(
      { method: 'POST', path: '/capture', ...send },
      options,
    );
    return res.capture;
  }
}

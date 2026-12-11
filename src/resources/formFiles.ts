/**
 * Files and signatures people send with form answers (file and signature questions, ADR-0023).
 * They're never public: each opens through a signed link that works for a few minutes. Needs
 * `lead:read`.
 */
import { type RequestOptions, path } from '../http.ts';
import { APIResource } from '../resource.ts';
import type { IsoDateTime } from '../types.ts';
import type { SignatureEvidence } from './pages.ts';

export interface FormFile {
  id: string;
  kind: 'file' | 'signature';
  /** The question: a form field's id, or a website form's field label. */
  field: string;
  label: string;
  name: string;
  contentType: string;
  size: number;
  /** Hex SHA-256 of the bytes. */
  sha256: string;
  /** `pdf_script`: the PDF has scripts; open it with care. */
  flags: string[];
  createdAt: IsoDateTime;
  /** The form answer it came with (a page form), or null (a website form). */
  leadId: string | null;
  contactId: string | null;
  signature: SignatureEvidence | null;
}

export interface FormFileLink {
  file: FormFile;
  /** Opens the file until `expiresAt` (a download, or shown in the page with `inline`). */
  url: string;
  expiresAt: IsoDateTime;
}

/** `zixip.formFiles`: files and signatures from form answers. */
export class FormFiles extends APIResource {
  /**
   * A file's details and a link that works for 10 minutes. `inline`: an image or a signature
   * opens in the page instead of downloading.
   * @example const { url } = await zixip.formFiles.link(response.files[0].id);
   */
  link(fileId: string, query?: { inline?: boolean }, options?: RequestOptions) {
    return this.getJson<FormFileLink>(
      path`/form-files/${fileId}`,
      query?.inline ? { inline: '1' } : undefined,
      options,
    );
  }

  /** A contact's files from every form, newest first. */
  async listForContact(contactId: string, options?: RequestOptions): Promise<FormFile[]> {
    const res = await this.getJson<{ files: FormFile[] }>(
      path`/contacts/${contactId}/files`,
      undefined,
      options,
    );
    return res.files;
  }
}

/**
 * Files and signatures people send with form answers (file and signature questions, ADR-0023).
 * They're never public: each opens through a signed link that works for a few minutes. Needs
 * `lead:read`.
 */
import { path } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.formFiles`: files and signatures from form answers. */
export class FormFiles extends APIResource {
    /**
     * A file's details and a link that works for 10 minutes. `inline`: an image or a signature
     * opens in the page instead of downloading.
     * @example const { url } = await zixip.formFiles.link(response.files[0].id);
     */
    link(fileId, query, options) {
        return this.getJson(path `/form-files/${fileId}`, query?.inline ? { inline: '1' } : undefined, options);
    }
    /** A contact's files from every form, newest first. */
    async listForContact(contactId, options) {
        const res = await this.getJson(path `/contacts/${contactId}/files`, undefined, options);
        return res.files;
    }
}
//# sourceMappingURL=formFiles.js.map
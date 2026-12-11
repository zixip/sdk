/**
 * File uploads for pages: images (stripped of metadata, converted) and PDFs. Needs `page:write`.
 * The file goes as the raw request body; its bytes, not its name or type, decide what it is.
 */
import { ownBytes } from '../http.js';
import { APIResource } from '../resource.js';
/** `zixip.assets`. */
export class Assets extends APIResource {
    /**
     * Uploads an image (PNG, JPEG, WebP...) or a PDF. Errors: `ValidationError` with code
     * `too_large`, `unsupported_type` or `bad_image`; `RateLimitError` past 100 uploads an hour.
     * @example
     * const input = document.querySelector('input[type=file]');
     * const asset = await zixip.assets.upload(input.files[0]);
     */
    async upload(data, options) {
        const contentType = typeof Blob !== 'undefined' && data instanceof Blob && data.type
            ? data.type
            : 'application/octet-stream';
        const res = await this.send('POST', '/assets', { rawBody: ArrayBuffer.isView(data) ? ownBytes(data) : data, contentType }, options);
        return res.asset;
    }
}
//# sourceMappingURL=assets.js.map
/**
 * File uploads for pages: images (stripped of metadata, converted) and PDFs. Needs `page:write`.
 * The file goes as the raw request body; its bytes, not its name or type, decide what it is.
 */
import { type RequestOptions, ownBytes } from '../http.ts';
import { APIResource } from '../resource.ts';

export interface Asset {
  id: string;
  /** Storage key: reference it from a page's document. */
  k: string;
  t: 'image' | 'pdf';
  w: number;
  h: number;
  /**
   * A private preview for the workspace's members, valid a day or more. The file goes public
   * only on a live page that uses it (`{content domain}/a/{slug}/{k}`) or as an active product's
   * picture; drafts' files never are.
   */
  url: string;
}

/** Anything `fetch` can send as a body: a `File`/`Blob`, bytes or an `ArrayBuffer`. */
export type AssetData = Blob | ArrayBuffer | ArrayBufferView;

/** `zixip.assets`. */
export class Assets extends APIResource {
  /**
   * Uploads an image (PNG, JPEG, WebP...) or a PDF. Errors: `ValidationError` with code
   * `too_large`, `unsupported_type` or `bad_image`; `RateLimitError` past 100 uploads an hour.
   * @example
   * const input = document.querySelector('input[type=file]');
   * const asset = await zixip.assets.upload(input.files[0]);
   */
  async upload(data: AssetData, options?: RequestOptions): Promise<Asset> {
    const contentType =
      typeof Blob !== 'undefined' && data instanceof Blob && data.type
        ? data.type
        : 'application/octet-stream';
    const res = await this.send<{ asset: Asset }>(
      'POST',
      '/assets',
      { rawBody: ArrayBuffer.isView(data) ? ownBytes(data) : data, contentType },
      options,
    );
    return res.asset;
  }
}

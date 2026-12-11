/**
 * `@zixip/sdk`: the official client for the Zixip REST API.
 *
 * @example
 * import { Zixip } from '@zixip/sdk';
 * const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });
 * for await (const contact of zixip.contacts.list({ stage: 'new' })) console.log(contact.email);
 */
import { Zixip } from './client.ts';

export * from './api.ts';
export { qrSvg } from './qr.ts';
export type { QrEcc, QrFinderStyle, QrFrame, QrLogo, QrModuleStyle, QrSvgOptions } from './qr.ts';

export default Zixip;

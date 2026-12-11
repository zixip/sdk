/**
 * `@zixip/sdk`: the official client for the Zixip REST API.
 *
 * @example
 * import { Zixip } from '@zixip/sdk';
 * const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });
 * for await (const contact of zixip.contacts.list({ stage: 'new' })) console.log(contact.email);
 */
import { Zixip } from './client.js';
export * from './api.js';
export { qrSvg } from './qr.js';
export default Zixip;
//# sourceMappingURL=index.js.map
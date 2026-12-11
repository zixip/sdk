/* oxlint-disable no-console -- an example prints what it did */
/**
 * A shop on a page: Inventory as a small online shop whose orders arrive on WhatsApp. Prices,
 * pictures and sold-out stay live from Inventory; Zixip never takes the payment.
 *
 *   bun packages/sdk/examples/page-shop.ts <page id> +573001234567
 *
 * After publishing: `import { Zixip } from '@zixip/sdk'`.
 */
import { Zixip } from '../src/index.ts';

const [pageId, whatsapp = '+573001234567'] = process.argv.slice(2);
if (!pageId) throw new Error('Pass a page id (zixip pages lists them)');
const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });

const { versionNo, blockId } = await zixip.pages.editShop(pageId, {
  title: 'Order online',
  source: 'all',
  checkout: { via: 'whatsapp', whatsapp },
  contact: 'optional',
});
await zixip.pages.setTheme(pageId, { preset: 'sand', button: 'pill' });

// Give people the page's short address, never its zixip.app one.
const page = await zixip.pages.get(pageId);
console.log(`Shop ${blockId} is live (version ${versionNo}): ${page.share[0] ?? page.url}`);

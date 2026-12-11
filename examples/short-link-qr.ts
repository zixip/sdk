/* oxlint-disable no-console -- an example prints what it did */
/**
 * A short link with a dynamic QR code: print the code, and change where it goes any time.
 *
 *   bun packages/sdk/examples/short-link-qr.ts https://cafe.example/menu
 *
 * After publishing: `import { Zixip } from '@zixip/sdk'`.
 */
import { writeFile } from 'node:fs/promises';
import { Zixip } from '../src/index.ts';

const url = process.argv[2] ?? 'https://example.com';
const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });

const link = await zixip.links.create({ name: 'Menu', target: { type: 'url', url } });
const { code } = await zixip.links.enableQr(link.id);
console.log(`Short link: ${link.host}/${link.code}`);

// The PNG in the link's saved design (or its public address, for an <img> or an email).
await writeFile(`${code}.png`, await zixip.links.qrPng(link.id));
console.log(`Wrote ${code}.png (${zixip.links.qrPngUrl(code)})`);

// Or an SVG drawn here, in any size and design.
await writeFile(`${code}.svg`, await zixip.links.qrSvg(link.id, { size: 1024 }));

/* oxlint-disable no-console -- an example prints what it did */
/**
 * Publishes a folder as a website at https://{slug}.zixip.app (created if the workspace has no
 * site with that slug; only changed files are uploaded).
 *
 *   bun examples/deploy-site.ts <folder> <slug>
 *
 * After publishing: `import { Zixip } from '@zixip/sdk'` and `import { deployDir } from '@zixip/sdk/node'`.
 */
import { Zixip } from '../src/index.ts';
import { deployDir } from '../src/node.ts';

const [dir = '.', site = 'my-site'] = process.argv.slice(2);
const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });

const result = await deployDir(zixip, dir, { site, note: 'From the deploy example' });
for (const warning of result.warnings) console.warn(`${warning.path}: ${warning.message}`);
console.log(`Version ${result.deploy.versionNo}, ${result.uploaded} files uploaded.`);
if (result.site.checking) console.log('Waiting for the safety check.');
else if (result.preview) console.log(`Preview or sign-in link: ${result.preview.url}`);
else console.log(`${result.site.state}: ${result.url}`);

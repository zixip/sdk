/* oxlint-disable no-console -- an example prints what it did */
/**
 * The workspace's plan and how much of each limit is used (what the MCP's whoami reports).
 *
 *   bun packages/sdk/examples/usage.ts
 *
 * After publishing: `import { EntitlementError, Zixip } from '@zixip/sdk'`.
 */
import { EntitlementError, Zixip } from '../src/index.ts';

const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });
const { key, org } = await zixip.whoami(); // works on every plan
console.log(`${org.name}, key "${key.name}" (${key.access})`);

try {
  const { plan, usage, near_limit } = await zixip.usage();
  console.log(`Plan: ${plan.name}`);
  for (const [name, u] of Object.entries(usage)) {
    console.log(`  ${name}: ${u.used} of ${u.limit ?? 'no limit'}`);
  }
  if (near_limit.length > 0) console.log(`Near the limit: ${near_limit.join(', ')}`);
} catch (error) {
  // Everything but whoami needs the API with a key (every plan; a custom plan may leave it out).
  if (error instanceof EntitlementError && error.entitlement === 'api.enabled') {
    console.log("This workspace's plan doesn't include the API with a key.");
  } else throw error;
}

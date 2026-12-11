/* oxlint-disable no-console -- an example prints what it did */
/**
 * The CRM: add a contact with a follow-up for tomorrow, then walk the newest contacts (pages are
 * fetched as you go).
 *
 *   bun packages/sdk/examples/contacts.ts ana@example.com "Ana Díaz"
 *
 * After publishing: `import { ConflictError, Zixip } from '@zixip/sdk'`.
 */
import { ConflictError, Zixip } from '../src/index.ts';

const [email = 'ana@example.com', name = 'Ana Díaz'] = process.argv.slice(2);
const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });

try {
  const { id } = await zixip.contacts.create({ name, email, tags: ['example'] });
  await zixip.contacts.followUp(id, {
    title: 'Say hello',
    dueAt: new Date(Date.now() + 86_400_000),
  });
  console.log(`Added ${email} with a follow-up for tomorrow.`);
} catch (error) {
  // Someone already in the CRM: `details.contactId` points at them.
  if (!(error instanceof ConflictError)) throw error;
  console.log(`${email} is already a contact.`);
}

const newest = await zixip.contacts.list({ stage: 'new' }).toArray({ limit: 10 });
for (const contact of newest) console.log(contact.name || '-', contact.email ?? contact.phone);

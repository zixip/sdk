# Examples

Runnable TypeScript, one per main use case. Until `@zixip/sdk` is on npm they import the SDK from
this repo (`../src/…`); after publishing, the import is `@zixip/sdk` (or the subpath named in each
file). Every example except the webhook receiver needs a secret API key (any plan):

```sh
export ZIXIP_API_KEY=zx_live_…   # Zixip app → Integrations → AI apps and API keys
bun packages/sdk/examples/deploy-site.ts ./my-site cafeluna
```

| File                  | What it does                                                       |
| --------------------- | ------------------------------------------------------------------ |
| `deploy-site.ts`      | Publishes a folder as `https://{slug}.zixip.app`                   |
| `short-link-qr.ts`    | A short link with a QR code, saved as a PNG                        |
| `contacts.ts`         | Adds a contact with a follow-up and lists the newest ones          |
| `page-shop.ts`        | Puts a shop on a page (orders by WhatsApp) and prints its address  |
| `usage.ts`            | The plan and how much of each limit is used                        |
| `webhook-receiver.ts` | A server that verifies Zixip webhooks (no key: the signing secret) |
| `contact-form.html`   | Any website's form → the CRM, with a publishable key (every plan)  |

They're typechecked with the package (`bun run typecheck`).

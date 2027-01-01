# Examples

Run the commands from the SDK repository root (`packages/sdk` in the monorepo).

For a hosted contact site or team tool, choose **Sites → New site → Use starter**.
You can also generate the files and check them offline with the CLI from this checkout.

```sh
zixip init ./team --private
zixip deploy ./team --private --access lead:read --dry-run
```

Run `zixip login` to choose a workspace, then publish with
`zixip deploy ./team --site my-team --private --access lead:read`.

## Private assignments

Use `assigned-work` for a read-only list of assigned jobs in English or Spanish. A manager
publishes the Jobs template in Records and assigns work to each team member. The Assigned
work role (`worker`) is enough for employees. Run the first command to check the files
offline. After signing in with `zixip login`, choose an unused name and publish.

```sh
zixip deploy ./examples/assigned-work --private --access record:read --dry-run
zixip deploy ./examples/assigned-work --site my-crew --private --access record:read
```

MCP clients can ask `site_kit` for `kind: "assigned_work"` and pass its files and private
settings to `deploy_site`. The site uses the signed-in member’s session and displays
assigned records from published collections. It never needs an API key.

## Other examples

For an external website, replace `zx_pub_REPLACE_WITH_YOUR_KEY` in `contact-form.html` with
a publishable key from Integrations. The example keeps the fields disabled until the SDK loads.
Keep the key and destination in the file so a link cannot change who receives the form.

The TypeScript examples below import from `../src`. For the server examples that access
your workspace, supply `ZIXIP_API_KEY` through your environment. Never put it in HTML,
a site folder or a chat. Only webhook verification needs the separate signing secret.

```sh
bun examples/deploy-site.ts ./my-site cafeluna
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

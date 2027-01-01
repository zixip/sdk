# Changelog

`@zixip/sdk` follows [semver](https://semver.org). Until 1.0, a minor version may change the API;
every change is listed here.

## 0.2.0 (GitHub)

Install the SDK and CLI from [zixip/sdk](https://github.com/zixip/sdk). Hosted sites
load only the browser modules they use. Existing sites can keep their script URLs.

- `records` supports business collections, assigned work and record revisions. Private
  tools can request `record:read` and, for edits, `record:write`. The GitHub example
  `examples/assigned-work` matches MCP’s `site_kit` with `kind: "assigned_work"`.
- The CLI supports `orders get` and `orders update` with the current order version.
  Refunds and payments record funds already exchanged by the merchant.
- `orders.update` records partial shipments, pickup, returns, inspection and seller-managed
  payments and refunds. `orders.get` includes paginated activity. `orders.list` accepts
  `stage` and `attention`. New owner-reviewed email events cover order progress.
- Public sites with customer accounts enabled expose `Site.customerAccountUrl` for navigation.
  Booking confirmations and the cart can offer a private link to save one transaction. Custom
  carts can use `cartCheckout({ navigate: false, offerAccount: true })` to get both links.
- `zixip.usage()` reports `usage.active_customers_this_month`, including the remaining
  allowance and reset date. Paid workspaces can see `customerAccounts` in available add-ons.
- `zixip email-flows` lists rule status and prepares drafts for owner review.
- Saved CLI credentials stay on their original API. Token and API requests refuse redirects.
  Forms reject private keys in `publishableKey` and leave inbox and pagination code out.
- `sites.start` creates a hosted contact site or private tool in one call. Starters use
  `createOnly` to guard existing sites. `sites.list()` reports `declarableAccess` before upload.
- Hosted starters load one preloaded ES module apiece. Use `contact.js` for a contact form
  and `tool.js` for a private workspace tool.
- The browser loads a smaller member client on private tools. For TypeScript, use
  `forMemberSite` from `@zixip/sdk/member`. Site calls reject reserved credentials and
  confirmations must match the workspace and the requested action.
- `zixip init` and `@zixip/sdk/starters` create a contact website or private team tool in English or Spanish.
- Site publishing checks for known credentials and supports `expectedUpdatedAt` and `site.checking`.
- An owner's write connection can prepare event emails with `mail.flows.list()` and
  `mail.flows.draft()`. Only the signed-in owner can approve a draft in the dashboard.
- Filter contacts by `hasEmail`, optionally verify the expected address when sending, and see
  automatic emails in contact history. Only an owner can enable rules in Settings → Email.

- Existing `sdk.js` pages retain synchronous QR. With `sdk/core.js` use
  `await Zixip.use('qr')` before drawing. The package omits development source maps.
- Private tools can use `@zixip/sdk/data`, `--private --access lead:read` and
  `deploy --dry-run`. The SDK checks scripts before creating or changing a site.

## 0.1.0 (GitHub)

- **REST client** (`new Zixip({ apiKey })`) for links and QR codes, pages, sites, the CRM,
  Inventory, orders, domains and webhooks. Typed errors, retries with backoff, cursor pagination,
  and an `Idempotency-Key` on every write so a retried request never runs twice.
- **Browser script**: a ~2 KB core (`window.Zixip`) that loads forms, products, QR codes and the
  API client only when the page uses them (`Zixip.use()`, or the `data-zixip-*` attributes).
- **Shop** (`zixip.shop`): handoff to WhatsApp, SMS, email or an external checkout, delivery, pickup and
  coupons; product variants (`products.setVariants`, `variantStock`); orders carry their payment,
  discount, delivery and variants (`order.paid`, `order.refunded` webhooks). In a site page, the
  `cart` browser module. Integrated Stripe processing is unavailable on the public service.
- **Entries** for what runs alone: `@zixip/sdk/webhooks`, `@zixip/sdk/errors`,
  `@zixip/sdk/forms`, `@zixip/sdk/site`, `@zixip/sdk/qr` and `@zixip/sdk/node` (deploying a
  folder).
- **CLI** (`zixip`): login, deploy and manage sites, links and QR codes, pages, contacts,
  products, orders and webhooks.
- The API, SDK, CLI and MCP are available on every standard plan. Individual features have their own entitlements.

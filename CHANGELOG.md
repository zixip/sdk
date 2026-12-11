# Changelog

`@zixip/sdk` follows [semver](https://semver.org). Until 1.0, a minor version may change the API;
every change is listed here.

## 0.1.0 (unreleased)

The first version. Not yet on npm: until it's published, pages load the browser script from
`/_zixip/sdk.js` (on a Zixip-hosted site) or `https://app.zixip.com/api/sdk.js` (anywhere else),
and code uses the REST API.

- **REST client** (`new Zixip({ apiKey })`) for links and QR codes, pages, sites, the CRM,
  Inventory, orders, domains and webhooks. Typed errors, retries with backoff, cursor pagination,
  and an `Idempotency-Key` on every write so a retried request never runs twice.
- **Browser script**: a ~2 KB core (`window.Zixip`) that loads forms, products, QR codes and the
  API client only when the page uses them (`Zixip.use()`, or the `data-zixip-*` attributes).
- **Shop** (`zixip.shop`): online payments on the seller's own Stripe, delivery, pickup and
  coupons; product variants (`products.setVariants`, `variantStock`); orders carry their payment,
  discount, delivery and variants (`order.paid`, `order.refunded` webhooks). In a site page, the
  `cart` browser module.
- **Entries** for what runs alone: `@zixip/sdk/webhooks`, `@zixip/sdk/errors`,
  `@zixip/sdk/forms`, `@zixip/sdk/site`, `@zixip/sdk/qr` and `@zixip/sdk/node` (deploying a
  folder).
- **CLI** (`zixip`): login, deploy and manage sites, links and QR codes, pages, contacts,
  products, orders and webhooks.
- The API with a key (REST, SDK and CLI) is on the **Business** plan.

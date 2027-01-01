# @zixip/sdk

The official TypeScript SDK and CLI for the Zixip REST API: hosted websites, contacts, tasks,
deals, links, QR codes, pages, Inventory, orders, analytics and webhooks.

- Publishes whole websites in one call (`zixip.sites.publish`, or `zixip deploy ./dist`), public
  or members only, at `https://{slug}.zixip.app` with lead capture, analytics and QR codes built
  in: no domain, database or backend. Made for AI agents too: see [`llms.txt`](llms.txt).
- Keeps one Inventory of products, prices and stock that menus, shops and sites read live.
- Works on any website: a publishable key and `Zixip.attachForms()` turn any HTML form into a
  lead source for the CRM, with no backend.
- A small browser script (`window.Zixip`, about 2.4 KB gzipped) that loads each feature only when
  a page uses it.
- One small dependency (`uqr`, the QR encoder). Otherwise only standard web APIs (`fetch`, `URL`,
  `AbortController`, WebCrypto).
- Runs in browsers, Node 20+, Bun, Deno and Cloudflare Workers.
- Typed requests and responses, auto-pagination, typed errors, retries with idempotency keys,
  timeouts, cancellation and webhook signature verification.

## Plans and keys

- **Secret API keys** (`zx_live_…`, read or write) are for the REST API, this SDK and the CLI, and
  work on **every plan** (since 2026-12-11). A custom plan without the API refuses them with 403
  `entitlement_required` (`EntitlementError`, `error.entitlement === 'api.enabled'`).
  `zixip.whoami()` (`GET /key`) answers on any plan.
- **Publishable keys** (`zx_pub_…`) can only add leads (`lead:capture`) and work on **every plan**.
  Forms on a site hosted by Zixip need no key at all.
- **The MCP server** (`https://app.zixip.com/api/mcp`, for ChatGPT, Claude, Gemini and other AI
  apps) works on every plan.

Create keys in the Zixip app: **Integrations → AI apps and API keys**. A key belongs to one
workspace.

## Install

Install `@zixip/sdk` 0.2.0 from [GitHub](https://github.com/zixip/sdk) with Node 20 or later.

```sh
npm install https://github.com/zixip/sdk/tarball/main     # SDK for a project
npm install -g https://github.com/zixip/sdk/tarball/main   # the zixip CLI, on your computer
zixip --version
```

- **In a page:** load the browser script. A site hosted by Zixip serves it at `/_zixip/sdk/core.js`;
  any other website loads `https://app.zixip.com/api/sdk/core.js`.
- **Server code:** import `@zixip/sdk` once installed, or call the REST API directly
  (`https://app.zixip.com/api`, with `Authorization: Bearer <key>`).

Once it's on npm, `npm install @zixip/sdk` (or bun add / pnpm add / yarn add) works the same.

### Package entry points

| Import                  | What it has                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------- |
| `@zixip/sdk`            | The client (`Zixip`), every resource and type, errors, `verifyWebhook`, `qrSvg`    |
| `@zixip/sdk/webhooks`   | `verifyWebhook`, its error and the event types; pulls in nothing else              |
| `@zixip/sdk/errors`     | The error classes                                                                  |
| `@zixip/sdk/forms`      | `attachForms`, `attachForm`, `readForm`                                            |
| `@zixip/sdk/booking`    | The appointment picker and booking form                                            |
| `@zixip/sdk/cart`       | The cart and checkout helpers                                                      |
| `@zixip/sdk/data`       | `attachData` and `fillRecord` for private tools                                    |
| `@zixip/sdk/site`       | A hosted site's live Inventory: `siteProducts`, `attachProducts`, `fillProduct`    |
| `@zixip/sdk/starters`   | `siteStarter` generates a contact site or a private team tool offline              |
| `@zixip/sdk/member`     | `forMemberSite` for typed private tools with member sign-in                        |
| `@zixip/sdk/site-files` | `prepare` validates files, `publishPrepared` uploads changed files                 |
| `@zixip/sdk/qr`         | `qrSvg`                                                                            |
| `@zixip/sdk/node`       | `deployDir`, `findSiteDir`, `readSiteDir`, `inspectSiteFiles` (Node, Bun and Deno) |

## Quick start (Node, Bun, Deno, Workers)

Needs a secret key, on any plan (see [Plans and keys](#plans-and-keys)).

```ts
import { Zixip } from '@zixip/sdk';

const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });

// Add a contact and schedule a follow-up
const { id } = await zixip.contacts.create({
  name: 'Ana Díaz',
  email: 'ana@example.com',
  tags: ['fair-2026'],
});
await zixip.contacts.followUp(id, {
  title: 'Send the quote',
  dueAt: new Date(Date.now() + 86_400_000),
});

// Every new contact, across all pages
for await (const contact of zixip.contacts.list({ stage: 'new' })) {
  console.log(contact.name, contact.email);
}

// A short link with a QR code
const link = await zixip.links.create({
  name: 'Menu',
  target: { type: 'url', url: 'https://cafe.co/menu' },
});
await zixip.links.enableQr(link.id);
```

More in [`examples/`](examples/): deploy a site, a short link with a QR PNG, contacts, a shop on a
page, plan usage and a webhook receiver.

### Options

| Option        | Default                     | Description                                                                                           |
| ------------- | --------------------------- | ----------------------------------------------------------------------------------------------------- |
| `apiKey`      | none                        | Sent as `Authorization: Bearer <key>`.                                                                |
| `orgId`       | from the key                | The workspace. With a key it's looked up once (`GET /key`) and cached. Required when using a session. |
| `baseUrl`     | `https://app.zixip.com/api` | e.g. `http://localhost:3000/api`.                                                                     |
| `fetch`       | `globalThis.fetch`          | A custom `fetch` (proxies, tests).                                                                    |
| `timeoutMs`   | `30000`                     | Per attempt.                                                                                          |
| `maxRetries`  | `2`                         | See [Retries](#retries-and-idempotency).                                                              |
| `headers`     | `{}`                        | Extra headers on every request.                                                                       |
| `credentials` | unset                       | `'include'` / `'same-origin'` to send the signed-in session's cookies (Zixip's own app).              |

Every method takes per-call options as its last argument:
`{ signal, idempotencyKey, timeoutMs, maxRetries, headers }`. Outside browsers every request
carries `x-zixip-sdk: js/0.2.0`.

```ts
const { key, org } = await zixip.whoami(); // key.access: 'read' | 'write', key.permissions, org.handle
const { plan, features, usage, near_limit } = await zixip.usage();
console.log(plan.name, `${usage.links.used}/${usage.links.limit ?? 'no limit'} links`);
```

`zixip.usage()` (`GET /orgs/{org}/usage`) returns the plan, what it includes (`features`, with
`api_keys` for the API), `usage` per resource (`{ used, limit, remaining, percent_used }`; monthly
quotas add `resets_on`), `near_limit` (80% or more), `over_limit`, `upgrade` (the next plan and
what it adds), `upgrade_url` (checkout for that plan), `add_ons` (each with `buy_url`) and `manage_plan_url`. Billing details in `plan` are shown only to
whoever can see the Plan tab (for a key, the person who made it).

## Hosted sites and team tools

Choose **Sites → New site → Use starter** for a contact website. Turn on **Private** when
creating a team tool. Review the starter and its permissions before choosing **Publish version**.
Zixip hosts the files, signs team members in and stores records in the workspace. Update the
inventory, bookings or contacts in the dashboard and the next live query gets the new data.
Publish another version only to change the files or declared permissions. Custom servers and
webhook receivers still need their own runtime.

### Customer accounts on a public website

The owner opens **Sites → select a website → Customers**, previews the records and turns on
**Customer accounts**. The account area runs on Zixip. A customer needs no workspace seat.
Guest checkout and booking remain available. Zixip sends verification codes at no extra
charge. Sending limits apply. Codes never consume CRM email credits.

Each verified email counts once per workspace each calendar month, on first sign-in or use
of a session from the previous month. Each site still has its own permissions. Guest purchases,
bookings, invitations and failed sign-ins use no places. At capacity, people already active
this month keep access. Other customers can sign in after the workspace’s monthly reset or
when its owner increases the limit.

```ts
const { usage, add_ons } = await zixip.usage();
const { used, limit, remaining, resets_on } = usage.active_customers_this_month;
const pack = add_ons.find((item) => item.name === 'customerAccounts');
```

MCP exposes the same fields through `whoami`. The owner can review a pack at `pack?.buy_url`
when available. Let the owner confirm all purchases. Keep billing data out of public site files.

Read the link in the authenticated build process. This example produces the entire navigation
item for a live site with accounts enabled. A page can use the same URL for a button.

```ts
const { customerAccountUrl } = await zixip.sites.get(siteId);
const accountLink = customerAccountUrl
  ? `<a href="${customerAccountUrl}" rel="noreferrer">My account</a>`
  : '';
```

An assistant gets the same public URL from `list_sites` as `customer_account_url`. The link
requires no browser script. Keep keys, sign-in forms and customer history out of site files.

- A customer can save an individual hosted-site booking from its confirmation. In the built-in
  cart, checking **Save to my account** requires the order email and offers a save link beside
  the payment or handoff link. A guest goes directly to the usual checkout.
- For a custom cart, call `cartCheckout({ email, navigate: false, offerAccount })` with the
  buyer's choice. Keep `order.url` for payment or handoff. Only when present, show
  `order.accountUrl` privately to that buyer in a separate link with `target="_blank"` and
  `rel="noreferrer"`. Keep that invitation out of storage, analytics and payment redirects.
- Each record needs its own invitation and a code sent to the original email. A customer can
  return to track saved orders, request returns on handed-over items and cancel or reschedule eligible appointments within the
  business's notice period. Contact matches, page blocks and team membership confer no access.
- An owner can replace a lost invitation or revoke one record in **Customers** or **Contacts →
  select a contact → Customer access**. Share the new link privately. It expires in 24 hours.
  Turning accounts off ends sessions and cancels unused invitations.

### Let an assistant start a site

The plugin's `deploy_site` accepts `{"name":"Studio","starter":"site","lang":"en"}`
for a new public contact form. Choose `"starter":"tool"` for a new private team tool.
With the SDK use an authenticated server or CLI client.

```ts
const launch = await zixip.sites.start({ kind: 'tool', name: 'Equipo', lang: 'es' });
console.log(launch.url, launch.site.state, launch.site.checking);
```

Both paths keep existing sites intact. Use files for updates. Check `declarableAccess`
on `sites.list()` or `declarable_access` on `list_sites` before requesting access.
The tool starts with `lead:read`. Only for requested edits pass `editable: true` in the SDK
or `access: ["lead:read","lead:write"]` in the plugin. Check for a pending safety review
before sharing the version. Open private tools with a workspace account.

A normal hosted site needs no SDK until it uses a feature. The starter files already load a
single browser module in parallel with the stylesheet. Keep the module preload and dynamic
import URLs identical. These are same-origin ES modules, with no global or credential.

| Starter      | Module                   | First SDK download, gzipped | Exports                                 |
| ------------ | ------------------------ | --------------------------- | --------------------------------------- |
| Contact site | `/_zixip/sdk/contact.js` | 5.4 KB                      | `attachForms`, `attachForm`, `readForm` |
| Private tool | `/_zixip/sdk/tool.js`    | 10.9 KB                     | `forSite`, `attachData`, `fillRecord`   |

The business template waits until the form approaches the viewport. Keep submission disabled
until the form is connected. For a shop, booking widget or signature pad load `core.js` once
with `defer`, then run setup in another deferred script after it. The npm package includes the CLI
and type declarations. Never serve the package itself to visitors.

You can also prepare a folder locally with Node.js 20 or newer. `init` requires a new
folder. It and `--dry-run` work offline without a credential. Check `zixip --help` for
these flags if you have an older installation.

```sh
zixip init ./contact --name "Café Luna" --lang es
zixip deploy ./contact --dry-run
zixip login
zixip whoami
zixip deploy ./contact --site cafeluna
```

Review the folder, workspace and address before the final command. A matching address in
the workspace replaces the current version. Use the dashboard to upload the folder if the
installed CLI doesn't list these commands.

### Publish from a server

A site is your own static files (HTML, CSS, JS, images, fonts) served at
`https://{slug}.zixip.app`, or on your own domain. Every deploy is a version you can roll back
to. Files are stored by SHA-256, so a redeploy uploads only what changed. Server scripts use a **write key** stored outside the site folder.
Every plan publishes sites (`sites.max`: Free 1, Starter 1, Pro 3, Business 20). On Free a site
lives only at its zixip.app address, each version goes live after a safety check of a few
seconds, and it gets 1,000 views by people a month (`viewsThisMonth`, `viewsMonthlyLimit`): past
that it rests (`state: 'resting'`, a "back soon" page) until the 1st. Starter and up have no
limit. The MCP server (`deploy_site`)
deploys the same way from an AI app.

```ts
import { Zixip } from '@zixip/sdk';

const zixip = new Zixip({ apiKey: process.env.ZIXIP_API_KEY });
const { url, deploy } = await zixip.sites.publish({
  name: 'Café Luna',
  slug: 'cafeluna', // found if the workspace has it, created if not
  files: {
    'index.html': html,
    'styles.css': css,
    'img/logo.png': await readFile('logo.png'), // bytes, strings or Blobs
  },
});
console.log(url, deploy.versionNo, deploy.safety, deploy.waitsForCheck);
```

From a folder (Node, Bun, Deno), or from the terminal:

```ts
import { deployDir } from '@zixip/sdk/node';
await deployDir(zixip, 'dist', { site: 'cafeluna', spa: true });
```

```sh
zixip login   # once: signs in through your browser
zixip deploy ./dist --site cafeluna --name "Café Luna"
zixip sites
```

Without a folder, `deploy` uses the
current one, or its build folder (`dist`, `out`, `build`) when it has no `index.html`. It warns
about what won't work on a static site: forms that post to another server, calls to `/api/…` or
`.php`, pasted Tag Manager or Meta Pixel snippets (`inspectSiteFiles` in `@zixip/sdk/node` runs the
same checks). For a private site, it prints the sign-in link.

**Google Tag Manager.** `sites.update(id, { gtmId: 'GTM-XXXXXXX' })` (or `--gtm`) loads the
container on every page and lets Google Analytics, Google Ads and Meta Pixel send data. A pasted
snippet is blocked by the site's security policy; use the setting. Available two weeks after the
workspace was created.

**Our features in the page, with no keys.** Every HTML response of a site carries
`<meta name="zixip-site">` and `<meta name="zixip-api">`, and the site's own origin is its
credential for lead capture:

```html
<form method="post" data-zixip-form data-zixip-name="Contact">
  <fieldset disabled>
    <label>Name <input name="name" /></label>
    <label>Email <input name="email" type="email" required /></label>
    <label>Message <textarea name="message"></textarea></label>
    <button>Send</button>
  </fieldset>
  <p role="status" data-zixip-status>Loading form…</p>
</form>
<div id="qr"></div>
<script src="/_zixip/sdk/core.js" defer></script>
<script type="module">
  const statusLine = document.querySelector('[data-zixip-status]');
  try {
    await Zixip.attachForms();
    document.querySelector('form[data-zixip-form] fieldset').disabled = false;
    statusLine.textContent = '';
  } catch {
    statusLine.textContent = 'The form could not load. Refresh this page to try again.';
  }
  if (window.Zixip) {
    await Zixip.use('qr');
    document.querySelector('#qr').innerHTML = Zixip.qrSvg(location.origin);
  }
</script>
```

Views are counted at the edge (`sites.stats(id, { days })`). Your own form code uses
`Zixip.forSite().leads.capture({ … })`. Public submissions return `{ accepted: true }`. On
published private sites, the SDK submits through the site's own origin using the visitor's live
member session.

**Internal tools (private sites that act as the member).** Deploy a private site with `access`
(`sites.publish({ …, visibility: 'private', access: ['lead:read'] })`, MCP `deploy_site`
`access`) and its code calls the API as whoever opened it, with their role and no key:
`const zixip = Zixip.forSite(); await zixip.me(); zixip.contacts.list({ tag: 'vip' })`. Each
member agrees once (again when the access or the deployer changes). Such a version runs scripts
only from its own files (no inline `<script>`, `on*=` or CDN scripts) and gets no service
workers. Render records as text: `Zixip.attachData()` fills `[data-zixip-list="contacts"]` from
its `<template>` with `data-zixip-field` (never `innerHTML`: contact names come from strangers).
Never copy CRM records into the site's files. With `'lead:write'` too it can change contacts,
follow-ups, deals and the inbox, only from a click (`user_gesture_required` otherwise); past 25
changes in an hour the member confirms "allow 100 more" in Zixip (the SDK opens the page, fires
`zixip:confirm` with `{ confirmUrl }`, waits, and sends the change again). The same window, for
that one call and showing exactly what it does, comes each time a site sends an email, deletes,
creates a link or changes where one goes (`'link:write'`, `'link:publish'`), takes a page offline
or back online (`'page:publish'`), or changes more than 25 records at once. Links from a site come a
page at a time (`links.listPaged({ limit: 200 })`). Creating contacts and editing a page's
content stay with the dashboard or the AI. MCP `site_kit` `{ kind: 'internal_tool' }` has a starter
with its CSS and JS as files.

To check that folder locally and publish it on Zixip, use these commands. The check needs no
credentials. Publishing needs a workspace member who can publish and holds each permission.

```sh
zixip init ./team --private --name "Team"
zixip deploy ./team --private --access lead:read --dry-run
zixip login
zixip deploy ./team --site my-team --private --access lead:read
```

The same files are available in code. Review the tool first. The final call publishes it
using the server-side client above.

```ts
import { siteStarter } from '@zixip/sdk/starters';

const team = siteStarter({ kind: 'tool', name: 'Team', lang: 'en' });
const result = await zixip.sites.publish({ name: 'Team', slug: 'my-team', ...team });
console.log(result.preview?.url ?? result.url);
```

Use the access flags on each version that needs them. Add `lead:write` only after
reviewing the broader editing permissions it grants. This enables the follow-up button. A read-only contact list needs only
`lead:read`. For a TypeScript tool built with a bundler, use the member entry. It lists
the supported methods in your editor. The SDK gets its identity and version from the hosted page.

```ts
import { forMemberSite } from '@zixip/sdk/member';
import { attachData } from '@zixip/sdk/data';

const client = forMemberSite();
const me = await client.me();
if (me.can.includes('lead:read')) await attachData({ client });
```

Keep this code in a JavaScript file served with the tool. Leave authorization headers
and API keys out. The browser script uses the same member client for `Zixip.forSite()`
on a private site that declares workspace access. Email history stays in the dashboard.
Email to one contact needs confirmation there for every private-tool send.

Lists include `contacts`, `tasks`, `deals`, `inbox`,
`links` (`link:read`) and `pages` (`page:read`). For a page, the `url` field in list
markup shows its first short address. Zixip hosts the files, signs members in and serves
the current records. No customer server, database or secret key in the page is needed.

**Limits:** 200 files, 5 MB each, 25 MB per version, `index.html` required, web file types only
(`SITE_FILE_TYPES`); the SDK checks them before uploading. **CSP:** a page may only `fetch` and
post forms to itself and the Zixip API (scripts, styles, images and fonts from any https CDN
are fine), so third-party form backends don't work: use `data-zixip-form`. A version with
password or card fields is held for review (`state: 'in_review'`).

`site.state` is one of `live`, `resting` (Free: past its month's views), `preview` (a workspace that can't publish),
`empty`, `archived`, `in_review` or `blocked`. When `site.checking` is true, the new
version is waiting for a safety check. Re-read `sites.get(id)` before announcing that
version as live. During the wait an earlier approved public version may remain online.
For an update after human review, pass the reviewed site's `updatedAt` as
`expectedUpdatedAt`. In the plugin pass `updated_at` from `list_sites` as `expected_updated_at`.
On conflict, read the current site and review again.
Never upload secrets. Local checks catch known key formats and private key headers, but
cannot identify every credential or inspect every binary.

**Your domain:** `domains.add('www.brand.com')`, publish the DNS records, `domains.verify(id)`,
then `domains.setUse(id, { use: 'site', siteId })`.

**QR codes** anywhere: `qrSvg(data, { color, background, margin, size, modules, finders, ecc,
logo, frame })` from `@zixip/sdk/qr` (or the root) returns an SVG string, drawn like the
dashboard's; `zixip.links.qrSvg(linkId)` draws a short link's dynamic code in its saved design.

## Browser modules

The browser script (`/_zixip/sdk/core.js` on a hosted site, `https://app.zixip.com/api/sdk/core.js`
anywhere else) sets up `window.Zixip` in about 2.4 KB gzipped. Each feature loads once, on
demand. The sizes below include each module's shared imports. A browser that has already
loaded a shared file reuses it. Existing pages at `/_zixip/sdk.js` or `/api/sdk.js` keep their
synchronous QR encoder. With the smaller script, call `await Zixip.use('qr')` before drawing.

| Module      | What loads it                                                                                                                     | Functions                                                                                                                   | Size (gzipped) |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `forms`     | `form[data-zixip-form]` in the HTML, a call to `attachForms()`, or `Zixip.use('forms')`                                           | `attachForms()`, `attachForm()`, `readForm()`                                                                               | about 6.5 KB   |
| `signature` | `input[data-zixip-signature]` in the HTML (sets itself up), or `attachSignatures()`                                               | `attachSignatures()`                                                                                                        | about 1.2 KB   |
| `products`  | `[data-zixip-product]` or `[data-zixip-products]` in the HTML, a call, or `Zixip.use('products')`                                 | `products()`, `siteProducts()`, `attachProducts()`, `fillProduct()`                                                         | about 1.9 KB   |
| `data`      | `[data-zixip-list]` in the HTML, or `attachData()` from a private tool                                                            | `attachData()` renders text and returns `{ reload }`                                                                        | about 1.9 KB   |
| `booking`   | `[data-zixip-booking]` in the HTML, a call to `attachBooking()`, or `Zixip.use('booking')`                                        | `attachBooking()`                                                                                                           | about 5.8 KB   |
| `cart`      | `[data-zixip-cart]`, `[data-zixip-add]` or `[data-zixip-cart-count]` in the HTML (sets itself up), a call, or `Zixip.use('cart')` | `attachCart()`, `addToCart()`, `cartQuote()`, `cartCheckout()`, `cartSetup()`, `cartItems()`, `clearCart()`, `setCartQty()` | about 6.8 KB   |
| `qr`        | `Zixip.use('qr')`                                                                                                                 | `qrSvg()`                                                                                                                   | about 7.2 KB   |
| `member`    | The first `Zixip.forSite()` request from a tool with workspace access                                                             | Member identity, CRM, links and pages                                                                                       | about 11.2 KB  |
| `client`    | A full REST client or a public site's API call                                                                                    | REST resources and errors. Webhook verification and publishing load separately                                              | about 16.3 KB  |

- The data attributes start fetching their module as soon as the script runs, so it's usually there
  by the time the page calls it.
- `Zixip.use('qr')` or `Zixip.use(['forms', 'products'])` loads modules explicitly and resolves
  with their exports.
- `attachForms()`, `attachProducts()`, `products()` and `siteProducts()` return promises.
  `attachForm()` returns its detach function at once.
- `qrSvg()`, `readForm()` and `fillProduct()` are synchronous, but only once their module is
  loaded; called before, they throw an error that says which module to load:

  ```js
  await Zixip.use('qr');
  el.innerHTML = Zixip.qrSvg(url);
  ```

- `Zixip.NotFoundError` and the other error classes answer `instanceof` before the `client` module
  arrives.

## Business records

Start with Jobs or define a collection for repairs, applications or equipment. Use a trusted
workspace client with `record:manage` to create collections. Publish after reviewing the impact.

```ts
const jobs = await zixip.records.template('en');
const draft = await zixip.records.draft(jobs);
// Present draft.impact to the person reviewing the collection before proceeding.
const collection = await zixip.records.publish(draft.collection.id, draft.collection.version);
const job = await zixip.records.create(collection.id, {
  revision: collection.revision,
  title: 'Office cleaning',
  reference: 'VISIT-001',
  values: { status: 'Scheduled', service: 'Deep clean' },
});
await zixip.records.update(job.id, {
  version: job.version,
  revision: job.revision,
  values: { status: 'In progress' },
});
```

`records.collections()` lists definitions. Use `records.discard(id, version)` to drop an unpublished draft after review. `records.assignees()` lists eligible people. Use stable field keys, integer minor units for money,
ISO dates and timestamps with an offset. Pass a contact ID and an assignee's workspace user ID
as `contactId` and `assigneeId`. A relation stores a target record ID. Photos use
`setPhoto(id, key, file, { version, revision })` after saving. Only JPEG, PNG or WebP images up to
5 MB and 16 megapixels are accepted. Use `photo(id, key)` to fetch authenticated JPEG bytes.
On a conflict, reload the record and collection, then review before retrying.

Call `importCsv(id, { revision, csv })` first to preview up to 250 rows. Use headers `title`,
`reference`, optional `contact_id` and `assignee_id`, and stable keys. Set `commit: true` after
review. Invalid rows block the batch and existing references are skipped. For `records.exportCsv`,
sign in as an owner or admin with `lead:export`. Choose extra columns via `fields`.

Start with the [private jobs example](https://github.com/zixip/sdk/tree/main/examples/assigned-work)
or ask MCP for `site_kit` with `kind: "assigned_work"`. Deploy its files with private visibility.
A private tool uses `forMemberSite().records` with `record:read` to list collections, list assigned
records and fetch one. Add `record:write` to edit only enabled fields. Public sites collect requests
with forms. Only a signed-in owner can share selected information from Records with a customer.

For staff who need only their own jobs, choose **Team → Assigned work** (role `worker`).
A staff invitation uses a team seat. Existing keys and connected apps retain their original scopes.
When `whoami` lacks `record:read`, authorize a new connection or use a new private workspace key.
Creating collections, importing and assigning work require `record:manage`.

## Inventory: products, prices and stock

One list of products feeds everything: menus, product and shop blocks on pages (linked by
`productId`), hosted sites (live, no key) and QR labels (counted short links). Prices are in major
units (`12.5` = $12.50).

```ts
await zixip.products.create({
  name: 'Cold brew 1 L',
  sku: 'CB-1L',
  price: 12.5,
  category: 'Coffee',
  trackStock: true,
  stock: 40,
});
await zixip.products.stock.add(id, -2, 'Sold at the fair'); // ConflictError below zero
await zixip.products.import([
  { sku: 'CB-1L', price: 13 },
  { name: 'Croissant', price: 3.75 },
]); // by SKU
await zixip.products.importCsv(csvText, { dryRun: true }); // English, Spanish, Shopify, WooCommerce
const { label } = await zixip.products.createLabel(id); // needs the product's `url`
const svg = qrSvg(label.qrText); // import { qrSvg } from '@zixip/sdk/qr'
```

On a site hosted by Zixip, HTML fills itself in from Inventory (sold-out items hide their Buy
button):

```html
<article data-zixip-product="CB-1L">
  <h3 data-zixip-field="name">Cold brew</h3>
  <p data-zixip-field="priceText">$12.50</p>
  <a data-zixip-field="url" data-zixip-buy>Buy</a>
  <span data-zixip-sold-out hidden>Sold out</span>
</article>
<script src="/_zixip/sdk/core.js" defer></script>
<script type="module">
  await Zixip.attachProducts();
</script>
```

`await Zixip.products({ category, available })` returns the same data for your own code (ESM:
`import { siteProducts, attachProducts } from '@zixip/sdk/site'`). CLI: `zixip products import
stock.csv`, `products export`, `products stock CB-1L -2`.

Pictures from a CSV's image column (or any web address) are downloaded into the workspace:

```ts
const result = await zixip.products.import([
  { sku: 'MUG-1', name: 'Mug', price: 9.99, imageUrl: 'https://cdn.example.com/mug.jpg' },
]);
const pics = await zixip.products.importImages(result.images); // { added, failed, left }
await zixip.products.setImageFromUrl(productId, 'https://cdn.example.com/cup.png');
```

## Pages

`pages.list()` and `pages.get(id)` give every page `share`: its short addresses, best first (a
`zixip.to` link pointing at it, then names on the workspace's domains). **Always give people
`share[0]`**, never the page's own zixip.app `url`.

```ts
const { pages } = await zixip.pages.list();
console.log(pages[0].title, pages[0].share[0]); // https://zixip.to/cafeluna
```

Block props are typed for every block type (`PageBlock<'shop'>`, `ShopBlockProps`,
`MenuBlockProps`, `FormBlockProps`…, generated from the API's schema). Helpers edit one block and
publish a new version, like the MCP tools of the same names:

```ts
await zixip.pages.editShop(pageId, { checkout: { via: 'whatsapp', whatsapp: '+573001234567' } });
await zixip.pages.editMenu(pageId, {
  sections: [{ name: 'Coffee', items: [{ name: 'Latte', price: '$4.50' }] }],
});
await zixip.pages.editForm(pageId, {
  fields: [{ id: 'name', kind: 'name', label: 'Your name', required: true }],
});
await zixip.pages.setTheme(pageId, { preset: 'night', icon: { type: 'emoji', emoji: '☕' } });
```

Settings left out keep their value. A page without that block gets one at the end; a page with
several takes `{ blockId }` as the last argument. `setTheme` takes `preset`, `button`, `fill`,
`font`, `header` and `icon` (`'default'` puts Zixip's favicon back).

### Google reviews

A `reviews` block gives the page "See our reviews on Google" and "Leave a review" buttons for one
business, from its place id (no rating or review text: Google's terms don't allow storing them).
Plans cover Free 1, Starter 3, Pro 10 and Business 25 places:

```ts
const { places } = await zixip.pages.searchPlaces('Café Luna, Bogotá'); // ids only, best first
const block: PageBlock<'reviews'> = {
  id: 'reviews1',
  type: 'reviews',
  props: { title: 'Café Luna', placeId: places[0].id, write: true },
};
```

## Link previews and deep links

When a link is shared in WhatsApp, iMessage, Slack, X, Facebook, LinkedIn or Discord, the card
shows what the destination says about itself (every plan) or the link's own preview (Pro and
Business). Deep links open YouTube, Instagram, TikTok, Spotify, WhatsApp, Amazon, Google Maps, X,
Facebook, LinkedIn or Telegram in the app on phones (Starter and up):

```ts
await zixip.links.setPreview(linkId, {
  title: 'Spring menu',
  description: 'New dishes',
  image: '',
});
await zixip.links.setDeepLink(linkId, true);
const { preview, deepLink } = await zixip.links.sharing(linkId);
```

## Sales on pages and websites

A `shop` block on a page shows Inventory live (all products, a category, or a pick) with prices
and stock. Visitors fill a cart; "Order" records the order and sends them to the shop's checkout:
WhatsApp, a text message, your own payment page or email. Zixip never takes the payment. Orders
need `lead:read` to read and `lead:write` to move:

```ts
const requests = await zixip.orders.list({ attention: 'requests' }).toArray();
const outstanding = await zixip.orders.list({ attention: 'balance_due' }).toArray();
const shipped = await zixip.orders.list({ stage: 'shipped' }).toArray();
const { orders, revenue, balances, top } = await zixip.orders.summary({ days: 30 });
```

The summary groups orders placed in that period by currency. Revenue is accepted sales less credits
and refunds. Balances show actual receipts, amounts still due and unrefunded cancelled deposits in minor units.

Open the right order and confirm the action with the seller. An order can be paid before or
after delivery. Confirming or marking it paid deducts counted stock once. Cancelling or
resetting releases stock before dispatch. After dispatch use returns and inspection.

```ts
// The seller accepted this delivery order and has received a $10 deposit on it.
let order = await zixip.orders.get(orderId);
order = await zixip.orders.setStatus(order.id, 'confirmed', { version: order.version });
order = await zixip.orders.update(order.id, {
  version: order.version,
  change: { action: 'payment', amountMinor: 1000, method: 'cash' },
});
const { receivedMinor, dueMinor, refundDueMinor, netMinor } = order.balance;
```

Pass one `change` per update. Use the returned `version` for the next step. On conflict,
read the order again and check what happened before repeating any operation. Monetary amounts
are in the currency’s minor units. A null `dueMinor` means a price is missing. A refund reduces
net receipts. A credit reduces the unpaid balance. Neither updates fulfillment.

| Change                                                                             | When to use it                                                                            |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `{action:'preparing'}`                                                             | Start work on a confirmed or paid order.                                                  |
| `{action:'ready'}` then `{action:'collected',quantities}`                          | Pickup, including partial collection.                                                     |
| `{action:'shipped',quantities,tracking}` then `{action:'delivered',quantities}`    | Record each shipment and handover. Tracking is an optional public code.                   |
| `{action:'return_received',quantities}` or `{action:'return_declined',quantities}` | Only receive goods in hand. Only decline requested units.                                 |
| `{action:'inspected',quantities:[{line:0,qty:2,restock:1}]}`                       | Inspect two returned units and add one sellable unit to the original stock.               |
| `{action:'payment',amountMinor,method}` or `{action:'refund',amountMinor,method}`  | Record money already collected or returned. Choose `cash`, `card`, `transfer` or `other`. |
| `{action:'credit',amountMinor}` or `{action:'reverse',entryVersion}`               | Reduce an unpaid balance or correct the last financial entry without deleting history.    |

`quantities` is an array such as `[{line:0,qty:1}]`. Positions start at zero in the original
order, even if a variant changes later. Refunds, credits and corrections need `crm:manage`.
Use optional `reference` for a private receipt identifier only. Never enter card or bank details.
Read `order.history.events` newest first, then `orders.get(id,{beforeVersion:nextVersion})` when
`history.nextVersion` is present. Use `history.reversible.version` for a correction when available. Other attention filters are `inspection` and `refund_due`.

Use `zixip orders --attention requests --json` and `zixip orders get <id> --json`. For an approved
change run `zixip orders update <id> <file.json>` with a file like
`{"version":2,"change":{"action":"preparing"}}`. Status shortcuts include `orders confirm 12`,
`orders paid 12` and `orders cancel 12`. Enabled rules may send an email to the matching buyer.
Public website code must never call staff order methods. Link to the customer account instead.

### Payments, delivery, coupons and variants

Hosted shops can hand orders to WhatsApp, SMS, email or the seller’s checkout link. An order
in Sales confirms that Zixip received it. Check payment with the seller before marking it paid.

The SDK also supports deployments with Stripe Connect. The public service does not currently
offer this integration. Check `shop.payments()` for `available`, `included` and
`account?.chargesEnabled` before offering it. Refunds on connected accounts follow the provider.

```ts
await zixip.shop.updateSettings({
  delivery: true,
  deliveryFee: 5,
  deliveryCurrency: 'USD',
  pickup: true,
  pickupNote: 'Calle 10 #5-20, 9am–6pm',
});
await zixip.shop.coupons.create({ code: 'SPRING', kind: 'percent', percent: 15, maxUses: 100 });
await zixip.products.setVariants(tee.id, [
  { options: { Size: 'S' }, sku: 'TEE-S', stock: 4 },
  { options: { Size: 'M' }, sku: 'TEE-M', stock: 6, price: 22 },
]);
const paidOnline = await zixip.orders.list({ payment: 'paid' }).toArray();
```

On a hosted site, the `cart` module adds a cart that checks out the same way (see
[Browser modules](#browser-modules) and `llms.txt`).

To acknowledge an order by email, see [CRM email](#crm-email).

## Bookings: appointments

Services, staff hours and settings live in the workspace; open times come from the API, and a
`booking` block on a page (or `Zixip.attachBooking()` on a hosted site) lets people book. Each
booking becomes a CRM contact; the customer gets emails with a calendar file and a link to
change or cancel. Reading needs `lead:read`, the rest `lead:write`:

```ts
const haircut = await zixip.bookings.createService({
  name: 'Haircut',
  durationMinutes: 45,
  price: { amount: 40, currency: 'USD' },
});
const { days } = await zixip.bookings.slots({ serviceId: haircut.id, from: '2026-12-10', days: 7 });
const booking = await zixip.bookings.create({
  serviceId: haircut.id,
  start: days[0].slots[0],
  name: 'Ana',
  email: 'ana@example.com',
});
await zixip.bookings.reschedule(booking.id, { start: days[1].slots[0] });
await zixip.bookings.cancel(booking.id, { reason: 'Sick' });
const upcoming = await zixip.bookings.list({ view: 'upcoming' }).toArray();
```

On a hosted site, no key and no extra cost for pages that don't book:

```html
<div data-zixip-booking></div>
<script src="/_zixip/sdk/core.js" defer></script>
<script type="module">
  await Zixip.attachBooking();
</script>
```

Webhooks: `booking.created`, `booking.rescheduled`, `booking.cancelled`. Limits per plan: services
(Free 1, Starter 10, Pro 50, Business 200), staff (1, 1, 3, 10) and bookings a month (20, 200,
1,000, 5,000).

## On any website: publishable keys

A **publishable key** (`zx_pub_…`) can only add leads, so it's made to sit in a public page, and it
works on every plan. Create one in **Integrations → AI apps and API keys** (choose Publishable),
and lock it to your website (`https://shop.example`) so other sites can't use it.

**No code: wire any HTML form.** Fields named `name`, `email`, `phone`, `company` and `message`
fill the contact; any other field is kept as an answer, labelled by its `<label>`; a ticked
`consent` box records the consent sentence; a checked `newsletter` box (never pre-ticked) subscribes
them to your newsletters (not another contact who shares their phone). People who send it show up in Contacts, with their
message on the timeline and a follow-up booked for whoever made the key.

```html
<form method="post" data-zixip-form data-zixip-name="Contact page" data-zixip-tags="website">
  <fieldset disabled>
    <label>Name <input name="name" autocomplete="name" /></label>
    <label>Email <input name="email" type="email" required /></label>
    <label>Message <textarea name="message"></textarea></label>
    <button>Send</button>
  </fieldset>
  <p role="status" data-zixip-status>Loading form…</p>
</form>
<script type="module">
  const statusLine = document.querySelector('[data-zixip-status]');
  try {
    const { attachForms } = await import('https://app.zixip.com/api/sdk/contact.js');
    attachForms({ publishableKey: 'zx_pub_…' });
    document.querySelector('form[data-zixip-form] fieldset').disabled = false;
    statusLine.textContent = '';
  } catch {
    statusLine.textContent = 'The form could not load. Refresh this page to try again.';
  }
</script>
```

`data-zixip-success` / `data-zixip-error` set the messages shown under the form; the form also
fires `zixip:success` and `zixip:error` events. A hidden honeypot field is added for bots. A full
example page is in [`examples/contact-form.html`](examples/contact-form.html).

**Files and signatures.** An `<input type="file">` in the form sends its file (up to 3 per form:
photos, PDF, Word/PowerPoint/Excel, text, CSV; the bytes decide the type, and programs or files
with macros are refused; the plan sets the largest size). A signature is a text input marked
`data-zixip-signature`: the `signature` module adds a pad to draw on before it, and typing the
full name stays the accessible way to sign. What signing agrees to goes in an element marked
`data-zixip-agreement`. Zixip keeps the files privately (the team downloads them through
short-lived links: `zixip.formFiles.link(id)`) and each signature as an SVG with the time, a
keyed hash of the IP and the text agreed to.

```html
<form data-zixip-form data-zixip-name="Waiver">
  <input name="email" type="email" required />
  <label for="photo">A photo of your ID</label>
  <input id="photo" name="photo" type="file" accept=".jpg,.png,.pdf" />
  <p data-zixip-agreement>I accept the waiver and the house rules.</p>
  <label for="sig">Signature</label>
  <input id="sig" name="signature" data-zixip-signature required placeholder="Your full name" />
  <button>Send</button>
</form>
```

**Your own form code** (React, Vue, anything; after publish):

```ts
import { Zixip } from '@zixip/sdk';

const zixip = new Zixip({ apiKey: 'zx_pub_…' });
await zixip.leads.capture({
  name: 'Ana',
  email: 'ana@example.com',
  message: 'Do you ship to Medellín?',
  fields: { Budget: '$1k–$5k' },
  tags: ['landing'],
});
// or, with your own form element:
import { attachForm } from '@zixip/sdk/forms';
attachForm(formElement, { client: zixip, onSuccess, onError });
```

Guards on publishable keys: they can't read or change anything else (every other call is 403),
a key locked to websites refuses other sites' pages (`origin_not_allowed`), each visitor gets 10
submissions per 10 minutes (`RateLimitError`), and your plan's contact limit holds
(`LimitReachedError`).

## Choosing credentials for browser code

- **Hosted public site.** Use `contact.js` for a contact form or `core.js` for several
  features. Zixip supplies the site identity.
- **Hosted private tool.** Declare the permissions the tool needs and let each member sign in.
  In a separate `app.js` file loaded with `type="module"`, check the current member's access.

```js
import { forSite } from '/_zixip/sdk/tool.js';

const client = forSite();
const me = await client.me();
if (me.can.includes('lead:read')) {
  const { total } = await client.contacts.list();
  document.querySelector('#count').textContent = String(total);
}
```

- **External website.** Use a publishable key for lead capture. For operations that require
  a secret key, call the SDK from a trusted server.
- **Secret keys.** Keep both read and write keys out of HTML, scripts and browser storage.
  Anyone who can run the app can inspect its network requests, even after sign-in.
  Revoke an exposed key in **Integrations → AI apps and API keys**.

Any key can also be locked to websites when it's created (`allowedOrigins`): requests without a
matching `Origin` header, including from servers, are then refused.

## What a key can do

| Key access | Permissions                                                                                                                                                                            |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public`   | `lead:capture` only (`leads.capture`): safe in a public page, every plan                                                                                                               |
| `read`     | `link:read`, `page:read`, `lead:read`, `record:read`, `analytics:read`                                                                                                                 |
| `write`    | read + `link:write`, `link:publish`, `page:write`, `page:publish`, `lead:write`, `lead:capture`, `integration:manage`, `crm:manage`, `mail:broadcast`, `record:write`, `record:manage` |

A key's permissions are also limited to what its creator can still do. Read and write keys work on
every plan (since 2026-12-11). A few things need a signed-in session in Zixip's own app instead: the CSV
exports (`contacts.exportCsv`, `pages.responses.exportCsv`, `records.exportCsv`, which need `lead:export`),
`leadEmails.set`, and the resources under [Internal](#internal-signed-in-zixip-app-only).
Deleting a workspace or an account is never in the SDK: the owner does it in person in Settings
→ Danger zone.

## Exporting your data

Everything at once, as one ZIP of CSV and JSON (contacts, form responses, deals, tasks, orders,
products, links, pages, sites, the team, daily analytics), built in the background and kept for
up to 2 days. A key's export lists teammates by name and role. Only signed-in managers can
include team email addresses, business records and private photos. Erasing a contact expires
previous download links and stops pending ZIPs. Request one at a time, up to 10 a day.

```ts
const zip = await zixip.exports.createAndDownload(); // asks, waits, downloads
await Bun.write('zixip-export.zip', zip);

// Or step by step
const job = await zixip.exports.create();
const done = await zixip.exports.get(job.id); // pending → running → ready (or failed)
const bytes = await zixip.exports.download(done.id);
```

One area at a time, straight away: `deals.exportCsv()`, `tasks.exportCsv()`, `orders.exportCsv()`
(`lead:read`), `pages.export(id)` (`page:read`, a page's content as JSON), `products.exportCsv()`,
and with a session `contacts.exportCsv()` and `pages.responses.exportCsv(id)`.

## Pagination

Paginated lists return a `PagePromise`: await it for one page, or iterate it for every item.

```ts
const page = await zixip.contacts.list({ tag: 'vip' });
page.data; // Contact[] (50 per page)
page.hasMore; // boolean
page.nextCursor; // pass as `cursor` to continue, or let the iterator do it
page.total; // extra fields of the endpoint (total, canWrite, …)

for await (const task of zixip.tasks.list({ view: 'overdue' })) console.log(task.title);

const first200 = await zixip.contacts.list({ sort: 'created' }).toArray({ limit: 200 });

for await (const p of zixip.deals.list().pages()) console.log(p.data.length);
```

Nothing is requested until you await or iterate. Paginated: `contacts.list`, `tasks.list`,
`deals.list`, `products.list`, `orders.list`, `links.listPaged`, `analytics.events` and
`pages.responses.list`. Other lists return everything at once: `links.list()` is a `Link[]` (it
follows every page for you), `pages.list()` is `{ pages, max, … }`, `sites.list()` is
`{ sites, … }`.

## Errors

Every error extends `ZixipError` (`status`, `code`, `message`, `details`, `requestId`). Branch on
the class or on `code`, not on `message`. `error.reason` and `error.field` read `details.reason`
(e.g. `mail_not_configured`, `bounce`) and `details.field` when the API gives them.

| Class                 | When                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `ValidationError`     | 400/422 `invalid_input` (`details` has the issues), 413 `too_large`, 415                       |
| `AuthenticationError` | 401: missing, unknown, revoked or expired key (`invalid_api_key`)                              |
| `PermissionError`     | 403 `forbidden`: the key or member lacks the permission                                        |
| `EntitlementError`    | 403 `entitlement_required`: the plan lacks a feature (`error.entitlement`, e.g. `api.enabled`) |
| `NotFoundError`       | 404: no such thing in this workspace                                                           |
| `ConflictError`       | 409 `conflict`, `duplicate_command`                                                            |
| `LimitReachedError`   | 409 `limit_reached`: a plan limit is used up (a `ConflictError`)                               |
| `RateLimitError`      | 429 after retries (`error.retryAfter` in seconds)                                              |
| `ServerError`         | 5xx                                                                                            |
| `ApiConnectionError`  | No response (network, DNS, CORS)                                                               |
| `TimeoutError`        | Took longer than `timeoutMs` (an `ApiConnectionError`)                                         |

```ts
import { ConflictError, EntitlementError } from '@zixip/sdk';

try {
  await zixip.contacts.create({ email: 'ana@example.com' });
} catch (error) {
  if (error instanceof ConflictError) {
    const { contactId } = error.details as { contactId: string }; // already a contact
  } else if (error instanceof EntitlementError) {
    console.log('The plan lacks', error.entitlement); // e.g. 'routing.rules' (A/B tests are Business)
  } else throw error;
}
```

Quote `error.requestId` when reporting a problem.

## Retries and idempotency

- **With an API key**, the SDK sends an `Idempotency-Key` (a UUID) on every `POST` and `PATCH`.
  The API runs a keyed write once and answers a repeat of the same request within an hour with the
  first answer (header `idempotent-replayed: true`). The same key on a different request is a 422.
- **Retried:** 429 (waiting `retry-after`), 502, 503, 504, network errors and timeouts, and 409
  `request_in_progress` (the first try with that key is still running), always with the same key.
  `GET`, `PUT` and `DELETE` are retried the same way.
- **With a session** (cookies), only `links.create`, `pages.create` and creating a workspace
  honour the key; other `POST`s and `PATCH`es aren't retried after a 5xx or a network error.
- A create retried after its response was lost returns the original 201, not 409
  `duplicate_command`.
- Waits back off exponentially with jitter (0.5 s, 1 s, 2 s … up to 8 s). `maxRetries` (default 2) caps the attempts; a `retry-after` longer than a minute throws `RateLimitError` instead.

Pass your own `idempotencyKey` only to dedupe across processes (a job queue that may run twice):

```ts
await zixip.links.create(input, { idempotencyKey: job.id }); // a UUID
```

Timeouts and cancellation:

```ts
const controller = new AbortController();
setTimeout(() => controller.abort(), 5_000);
await zixip.analytics.breakdown(
  { interval: 'ytd' },
  { signal: controller.signal, timeoutMs: 60_000 },
);
```

## Webhooks

Add an endpoint and keep its secret:

```ts
const { id, secret } = await zixip.webhooks.create({
  url: 'https://example.com/hooks/zixip',
  description: 'CRM sync',
  events: ['lead.created', 'contact.created', 'task.completed', 'deal.stage_changed'],
});
await zixip.webhooks.test(id); // sends a `webhook.test` delivery
```

Deliveries are signed per [Standard Webhooks](https://www.standardwebhooks.com/). Verify them with
the **raw** body (not re-serialized JSON); `verifyWebhook` checks the signature (constant time, any
of several space-separated signatures) and that the timestamp is within 5 minutes, then returns
the typed event. It throws `WebhookVerificationError` otherwise. Deliveries may repeat: dedupe on
the `webhook-id` header. `@zixip/sdk/webhooks` has `verifyWebhook` alone, for a small receiver.

Events: `lead.created`, `contact.created`, `task.created`, `task.completed`, `deal.created`,
`deal.stage_changed`, `order.created` (a shop order: lines, total, buyer), `booking.created`,
`booking.rescheduled`, `booking.cancelled`, `broadcast.sent` (a newsletter finished: counts, no
recipients), `contact.unsubscribed`, and `webhook.test`.
Payloads are `{ type, timestamp, data }` with snake_case `data` (see the `WebhookEvent` type).

**Hono, Cloudflare Workers, Bun, Deno**

```ts
import { WebhookVerificationError, verifyWebhook } from '@zixip/sdk/webhooks';

app.post('/hooks/zixip', async (c) => {
  try {
    const event = await verifyWebhook({
      payload: await c.req.text(),
      headers: c.req.raw.headers,
      secret: c.env.ZIXIP_WEBHOOK_SECRET,
    });
    if (event.type === 'lead.created') console.log(event.data.fields, event.data.contact?.email);
    return c.body(null, 204);
  } catch (error) {
    if (error instanceof WebhookVerificationError) return c.text('Invalid signature', 401);
    throw error;
  }
});
```

**Express**

```ts
import express from 'express';
import { verifyWebhook } from '@zixip/sdk/webhooks';

app.post('/hooks/zixip', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const event = await verifyWebhook({
      payload: req.body,
      headers: req.headers,
      secret: process.env.ZIXIP_WEBHOOK_SECRET!,
    });
    // handle event…
    res.sendStatus(204);
  } catch {
    res.sendStatus(401);
  }
});
```

**Plain Workers `fetch` handler**

```ts
export default {
  async fetch(request: Request, env: { ZIXIP_WEBHOOK_SECRET: string }) {
    const event = await verifyWebhook({
      payload: await request.text(),
      headers: request.headers,
      secret: env.ZIXIP_WEBHOOK_SECRET,
    });
    return new Response(null, { status: 204 });
  },
};
```

A full receiver is in [`examples/webhook-receiver.ts`](examples/webhook-receiver.ts).

## CRM: tasks, follow-ups, deals & activities

Contacts carry `nextFollowUpAt` and `openTasks`; `contacts.get` also returns the contact's
`tasks` and `deals`. Instants (`dueAt`, `remindAt`, `at`) accept a `Date` or an ISO string with an
offset. Every write resolves to the task or deal as it is now.

**Tasks and follow-ups**

```ts
// Schedule a follow-up for a contact (a `follow_up` task)
const task = await zixip.contacts.followUp(contactId, {
  title: 'Send the quote',
  dueAt: '2026-12-04T15:00:00-05:00',
  remindAt: '2026-12-04T14:00:00-05:00',
});

// Or any task, about a contact and/or a deal
await zixip.tasks.create({ title: 'Prepare the demo', kind: 'meeting', priority: 'high', dealId });

// The to-do list: open (default), overdue, today, upcoming, unscheduled, done, all
for await (const t of zixip.tasks.list({ view: 'today', tz: 'America/Bogota' }))
  console.log(t.title, t.contact?.name);
const counts = await zixip.tasks.counts(); // { open, overdue, today, upcoming, unscheduled, doneThisWeek }

// Finish it, note the outcome and schedule the next touch in one step
const { followUp } = await zixip.tasks.complete(task.id, {
  outcome: 'Sent the quote',
  followUp: { title: 'Ask about the quote', dueAt: new Date(Date.now() + 3 * 86_400_000) },
});
await zixip.tasks.reopen(task.id);
await zixip.tasks.update(task.id, { dueAt: null }); // someday
```

`assignee` filters take `me` (the signed-in person; nothing for an API key), `none` or a user id
from `zixip.crm.members()`. Tasks created with an API key are unassigned unless you pass
`assigneeId`.

**Deals**

```ts
const deal = await zixip.deals.create({
  title: 'Website redesign',
  value: 1800,
  currency: 'USD',
  contactId,
});
await zixip.deals.move(deal.id, 'proposal');
await zixip.deals.win(deal.id); // winning a deal wins its contact
await zixip.deals.lose(otherId, 'Went with a competitor');

const board = await zixip.deals.pipeline(); // per stage: count and value per currency (raw, weighted)
board.last30Days; // { won, lost, winRate, wonValues: [{ currency, value }] }
const open = await zixip.deals.list({ stage: 'open', owner: 'none' }).toArray();
const { deal: d, tasks } = await zixip.deals.get(deal.id);
```

Stages: `lead`, `qualified`, `proposal`, `negotiation`, `won`, `lost`. Values are in the
currency's major unit (1250.5 = $1,250.50), two decimals at most.

**Logged activities** (calls, emails, meetings, messages, visits)

```ts
const { activity, contact } = await zixip.contacts.activities.log(contactId, {
  type: 'call',
  body: 'No answer',
  outcome: 'Left a voicemail',
  completeTaskId: task.id, // finishes the task this call was for
  followUp: { title: 'Call again', dueAt: '2026-12-05T10:00:00-05:00' },
});
await zixip.contacts.activities.logEmail(contactId, 'Sent the brochure', { dealId });

// Activities are edited and deleted like notes
await zixip.contacts.notes.edit(contactId, activity.id, 'No answer, line busy');
await zixip.contacts.notes.delete(contactId, activity.id);
```

A first logged touch moves a `new` contact to `contacted`.

## CRM email

Use **Write email** in Contacts, Inbox or Settings → Email to choose one saved contact. An order
or deal with a linked email opens the same composer. For automatic messages, only a signed-in
workspace owner can use **Settings → Email → Automatic emails**. Choose a rule, review the
sender and plain-text message, switch on **Send automatically**, then save. Rules start off and
can be saved while off. No email provider, hosting account or webhook is needed on your side.

An owner can also ask a connected AI app to prepare the message. Use `list_email_flows`,
then `draft_email_flow` with the chosen event, plain-text subject and body. Include the
listed rule `version` and pending draft's `draftId` as `draft_id` when revising. Give the owner
the returned `reviewUrl`. They can preview, edit, discard, save while off or explicitly enable
it in the dashboard. A draft never sends or replaces a live email.

The SDK does the same through the owner's write connection from trusted code. This example
prepares a new message and leaves any existing configuration alone.

```ts
const event = 'order_received';
const { flows, drafts } = await zixip.mail.flows.list();
const pending = drafts.find((item) => item.event === event);
if (pending) {
  console.log(pending.reviewUrl);
} else if (!flows.some((item) => item.event === event)) {
  const draft = await zixip.mail.flows.draft(event, {
    subject: 'We received your order',
    body: 'Thank you for ordering. Reply here if you have any questions.',
  });
  console.log(draft.reviewUrl);
}
```

Choose `form_received`, `order_received`, `deal_won` or a separate order update. Options include
`order_confirmed`, `order_preparing`, `order_ready`, `order_shipped`, `order_delivered`,
`order_collected`, `order_cancelled`, `order_return`, `order_payment` and `order_refund`.
Owners enable these individually under **Settings → Email → Automatic emails → Order updates**.
Messages include the order number, change, applicable quantity, amount or tracking code in the
body. Keep the text accurate for partial updates. Omit `from` to use the shared sender.
To revise, first confirm the change with the owner and supply the current `version` and
`draftId` where present. On a conflict, fetch the latest state. A private site cannot manage
these rules. Draft links require sign-in and expire when the underlying grant or rule changes.

| Rule           | When a message can go out                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Form received  | A page form or public website capture includes the contact’s email. At most once per contact in 24 hours.                                        |
| Order received | An order reaches Sales with a matching contact email. The message includes the order number and any priced total. It says nothing about payment. |
| Deal won       | The deal is won and has a linked contact. Reopening the deal does not send a second message. Private tool edits are excluded.                    |

For a command-line agent with an owner sign-in, run `zixip email-flows --json` first.
For example, when no rule or draft exists yet, the agent can prepare an acknowledgment.

```sh
zixip email-flows draft order_received --subject "Order received" --body "We received your order. Reply here with any questions."
```

For existing rules pass `--rule-version` and for an approved draft replacement also pass
`--draft-id`. Share the review link with the owner. The command never sends or enables a rule.

Use `<input type="email" name="email">` in a labelled website form. The standard cart already
offers an optional email field for orders handed to sellers. Suppressed and unsubscribed
addresses are skipped. Rules use the workspace’s contact email allowance on Starter and up.
Replies appear in Inbox and on the contact. Changes to a rule cancel its pending sends.
Private tools skip automatic emails. Members confirm direct email in Zixip.

For a manual send, look up the person with `contacts.list({ q, hasEmail: true })` and pass
the reviewed address in `expectedEmail` to `contacts.emails.send`. It only checks for a changed
recipient. The address always comes from that contact. Check `flowEvent` in email history to
avoid duplicate follow-ups. Use newsletters for promotions and only with subscribed contacts.

Sending from your own backend requires `lead:write` and the plan’s email allowance.

```ts
const email = await zixip.contacts.emails.send(contactId, {
  expectedEmail: 'omar@example.com', // optional safeguard against contact edits
  subject: 'Your quote',
  body: 'Hi Omar,\n\nHere it is: https://cafeluna.com/quote\n\nAna',
  completeTaskId: task.id, // optional: the follow-up this email finishes
});
email.status; // 'queued' until submission starts. 'unconfirmed' means the provider may have accepted it.

const thread = await zixip.contacts.emails.list(contactId); // both ways, newest first
await zixip.contacts.emails.reply(contactId, thread[0].id, {
  subject: 'Re: Your quote',
  body: '…',
});
```

- **Plain text in, text and HTML out.** Links in `body` become clickable. The recipient sees
  `fromName`, which defaults to your name and workspace. A key uses its creator’s name when
  available. Automatic rules use the workspace name.
- **Replies come back to the CRM.** Every email carries a private reply-to address; the
  contact's answer is saved as an `in` email (`status: 'received'`, `inReplyToId` set) and shows
  on the timeline as an `email` event. The teammate who sent it also gets a reply notification,
  including the creator of a key or the owner who enabled the rule.
- **Status:** `queued` → `sent` → `delivered`; `bounced` or `complained` when the recipient's
  server or the person refused it. A `failed` email includes a reason in `error`. Check with the
  recipient before resending if the reason is `unconfirmed_timeout`.
- **Timeline:** sending writes an `email` event (`{ emailId, direction, subject, snippet }`),
  and `contacts.get` returns the contact’s `emails`. Only a manual send moves a `new` contact
  to `contacted`.

**Sender domains.** Without one, mail goes from the workspace's shared address
(`settings.defaultFrom`, e.g. `cafeluna@mail.zixip.com`). To send as `ana@cafeluna.com`, add the
domain and publish its workspace-specific TXT record and three DKIM CNAME records (needs
`integration:manage`; write keys have it). Records with `optional: true` are recommended for
inbox placement: a bounce domain (an MX with `priority` and an SPF TXT on
`zixip-bounce.{domain}`; the domain's own SPF stays as it is) and a DMARC TXT when the domain has
none. They drop off the list once they're in place, and Zixip checks the domain on its own every
few minutes:

```ts
const { id, records } = await zixip.mail.domains.add('cafeluna.com');
// Publish every returned record, including the TXT record for this registration.
const domain = await zixip.mail.domains.check(id); // status: 'pending' | 'verified' | 'failed'
await zixip.contacts.emails.send(contactId, { subject, body, from: 'ana@cafeluna.com' });
await zixip.mail.domains.remove(id);
```

**Limits and suppression.**

```ts
const { usage, defaultFrom, domains, enabled } = await zixip.mail.settings();
usage; // { sentThisMonth, monthlyMax, domains, domainsMax }
```

- `mail.monthly_max` emails per calendar month (UTC) and `mail.domains.max` sender domains per
  plan; at most 100 emails an hour per workspace. Over either: `LimitReachedError`.
- An address that bounced permanently, or whose owner marked an email as spam, is suppressed:
  sending to it is a `ConflictError` with `error.reason` `bounce` or `complaint`.
- A contact without an email is a `ValidationError` with `error.field === 'to'`; a `from` on a
  domain that isn't verified, `error.field === 'from'`.
- `enabled: false` means email isn't set up on this server: sending is a `PermissionError` with
  `error.reason === 'mail_not_configured'`.
- With an API key, a send is retried with the same `Idempotency-Key`, so a lost response never
  sends it twice. With a session it isn't retried after a 5xx or a network error.

## Newsletters

One email to every **subscribed** contact in an audience: any of these tags, AND any of these
stages, AND any of these sources. Writing and sending needs `mail:broadcast` (Owners, Admins, write
keys); reading, `lead:read`.

```ts
// Only people who agreed: a form's newsletter checkbox, or your word that they agreed elsewhere.
await zixip.contacts.setMarketing([anaId, omarId], 'subscribed', { attest: true });
await zixip.broadcasts.updateSettings({ postalAddress: 'Calle 10 #5-20, Medellín' });

const draft = await zixip.broadcasts.create({
  subject: 'December news',
  preheader: 'We open late on Fridays',
  body: 'Hi {{first_name}},\n\n# Late Fridays\n\n- Open until 11 pm\n\n[See the menu](https://zixip.to/menu)',
  audience: { tags: ['regulars'] },
});
await zixip.broadcasts.audience({ tags: ['regulars'] }); // { count, importedLeftOut }
await zixip.broadcasts.test(draft.id); // signed-in people only
await zixip.broadcasts.start(draft.id, { at: '2026-12-15T14:00:00Z' }); // or now
const { stats, links } = await zixip.broadcasts.get(draft.id);
```

- The body is plain text with `# heading`, `- bullet`, `**bold**`, `[Button](https://…)` alone on
  a line (a button) and `{{first_name}}`, inside one designed template with your workspace's name,
  accent color, postal address (required) and a one-click unsubscribe link.
- No open tracking. `links` counts human clicks on your own short links in the body.
- Limits: `mail.broadcasts.monthly_max` newsletter emails a month (Free 0, Starter 2,000, Pro
  10,000, Business 50,000), apart from one-to-one email; from the shared address a newsletter
  reaches up to 100 people (verify your domain for more); a new workspace sends 20 emails a day.
- `cancel(id)` puts a scheduled newsletter back to a draft or stops one that is sending.

## Pipeline stages and the shared inbox

```ts
const { stages } = await zixip.contactStages.list(); // new, contacted, qualified, won, lost + yours
await zixip.contactStages.create({ label: 'Proposal sent', before: 'won' }); // key: proposal_sent
await zixip.contacts.setStage(contactId, 'proposal_sent');
await zixip.contactStages.archive('qualified', { moveTo: 'proposal_sent' });

const open = await zixip.inbox.list({ assignee: 'unassigned' }); // form messages, replies, bookings
await zixip.inbox.assign([open.data[0].id], teammateId);
await zixip.inbox.setStatus([open.data[0].id], 'done');
```

People who share a phone are one contact. When the name on a message isn't the contact's, the
thread's `submittedName` has it (null otherwise), so show `submittedName ?? contact?.name`.

Changing stages needs `crm:manage` (Owners, Admins). The **Sales** role (`sales`) works contacts,
deals, tasks, orders, bookings, the inbox and assigned records. The **Assigned work** role (`worker`) opens private tools and updates team fields on assigned records without access to the CRM.

## CLI

`zixip` (`npm install -g https://github.com/zixip/sdk/tarball/main`). Works on every plan. Sign in once
with `zixip login`: Zixip opens in your browser, you pick the workspace and select Allow, with no
key to copy (OAuth with PKCE and a loopback address, approved for the REST API; the token refreshes
itself). Servers and CI pass a key instead: `--api-key` or `ZIXIP_API_KEY`.

```text
Account:
  zixip login                       Signs in through your browser (no key to copy)
  zixip login --key                 Saves an API key instead (asks for it; or --api-key <key>)
  zixip logout                      Signs out on this computer and disconnects the sign-in
  zixip whoami                      The key, the workspace, its plan and usage

Sites:
  zixip init <dir> [--private]      Writes a contact site or read-only private tool
        [--name <name>] [--lang en|es]   Requires a new folder. Works offline.
  zixip deploy [dir] --site <slug>  Publishes a folder at https://<slug>.zixip.app
        [--name <name>] [--spa] [--private|--public] [--gtm <id>|off] [--note <text>]
        [--skip-unsupported] [--access lead:read,lead:write]
  zixip deploy [dir] --dry-run      Checks files locally without signing in or uploading
  zixip sites                       Lists the sites
  zixip sites versions <slug>       A site's versions, newest first
  zixip sites rollback <slug> [<n>] Serves version n again (default: the one before)
  zixip sites visibility <slug> public|private

Links and QR codes:
  zixip links                       Lists the links
  zixip links create <url> [--name <name>]
  zixip links set <link> <url>      Changes where a link goes (by id, code or name)
  zixip qr <link> [--png] [-o <file>]
      The link's QR code in its saved design: SVG (default, drawn here) or PNG. Without -o,
      writes <code>.svg / <code>.png.

Pages:
  zixip pages                       Lists the pages with their short addresses
  zixip pages get <id|slug>         One page: its short addresses and blocks

Contacts:
  zixip contacts [--q <text>] [--limit <n>]
  zixip contacts add --email <email> [--name <name>] [--phone <phone>] [--company <c>]
        [--tag <tag>]

Owner-reviewed email:
  zixip email-flows                 Lists rules and pending drafts
  zixip email-flows draft <event> --subject <line> --body <text>
        [--from <verified address>] [--rule-version <id>] [--draft-id <id>]
      Events include form_received, deal_won, order_received and order updates.
      Order updates use order_ plus confirmed, preparing, ready, shipped, delivered,
      collected, cancelled, return, payment or refund. Only the owner can enable them.

Inventory and orders:
  zixip products                    Lists products (SKU, name, price, stock)
  zixip products import <file.csv> [--dry-run] [--no-images]
  zixip products export [file.csv]
  zixip products stock <sku> <+n|-n|=n> [--note <text>]
  zixip orders [--status new|confirmed|paid|cancelled] [--stage <stage>] [--attention <task>]
  zixip orders get <id> --json
  zixip orders update <id> <file.json>   One {version, change} entry. May notify the buyer.
  zixip orders confirm|paid|cancel|reopen <number>

Webhooks:
  zixip webhooks                    Lists the endpoints
  zixip webhooks test <id>          Sends a webhook.test event

Every command takes:
  --api-key <key>    The key to use (else ZIXIP_API_KEY, else the saved one)
  --base-url <url>   The API, e.g. http://localhost:3000/api (else ZIXIP_BASE_URL)
  --json             Print the API's answer as JSON
  -h, --help         This help
  -v, --version      The version
```

- Saved credentials work only at the API address used to sign in. To change servers, sign
  in separately. For a custom API in CI set `ZIXIP_BASE_URL` together with `ZIXIP_API_KEY`.
  Use HTTPS except for local development on localhost. The client refuses API redirects.
- **The credential:** `--api-key`, then `ZIXIP_API_KEY`, then what `zixip login` saved in
  `~/.config/zixip/config.json` (the browser sign-in, refreshed before it expires, or a key).
- **Exit codes:** 0 done, 1 the API or the network refused, 2 a mistake in the command. Unknown
  flags are refused. Errors print one line (`ZIXIP_DEBUG=1` shows the stack).
- `deploy` prints a preview link for a workspace without publishing and the members' sign-in link for a private
  site.

## Reference

All paths are under the base URL; `{org}` is resolved for you. Every route below takes a secret key on any
plan; `leads.capture` takes a publishable key too.

| Method                                                | HTTP route                                                                         | Needs                                                   |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `whoami()`                                            | `GET /key`                                                                         | API key (any plan)                                      |
| `usage()`                                             | `GET /orgs/{org}/usage`                                                            | `link:read`                                             |
| `leads.capture(input)`                                | `POST /capture`                                                                    | `lead:capture` (publishable)                            |
| `leads.list({ limit })`                               | `GET /orgs/{org}/leads`                                                            | `lead:read`                                             |
| **Contacts**                                          |                                                                                    |                                                         |
| `contacts.list(params)`                               | `GET /orgs/{org}/contacts`                                                         | `lead:read`                                             |
| `contacts.get(id)`                                    | `GET /orgs/{org}/contacts/{id}`                                                    | `lead:read`                                             |
| `contacts.create(input)`                              | `POST /orgs/{org}/contacts`                                                        | `lead:write`                                            |
| `contacts.update(id, fields)`                         | `PUT /orgs/{org}/contacts/{id}`                                                    | `lead:write`                                            |
| `contacts.setStage(id, stage)`                        | `PUT /orgs/{org}/contacts/{id}/stage`                                              | `lead:write`                                            |
| `contacts.delete(id)`                                 | `DELETE /orgs/{org}/contacts/{id}`                                                 | `lead:write`                                            |
| `contacts.merge(keepId, mergeId)`                     | `POST /orgs/{org}/contacts/merge`                                                  | `lead:write`                                            |
| `contacts.duplicates()`                               | `GET /orgs/{org}/contacts/duplicates`                                              | `lead:read`                                             |
| `contacts.tags()`                                     | `GET /orgs/{org}/contacts/tags`                                                    | `lead:read`                                             |
| `contacts.stages(filter)`                             | `GET /orgs/{org}/contacts/stages`                                                  | `lead:read`                                             |
| `contacts.sources(range)`                             | `GET /orgs/{org}/contacts/sources`                                                 | `lead:read`                                             |
| `contacts.import(csv \| input)`                       | `POST /orgs/{org}/contacts/import`                                                 | `lead:write`                                            |
| `contacts.exportCsv(params)`                          | `GET /orgs/{org}/contacts/export.csv`                                              | `lead:export` (session)                                 |
| `contacts.followUp(id, input)`                        | `POST /orgs/{org}/tasks`                                                           | `lead:write`                                            |
| `contacts.notes.add(id, body)`                        | `POST /orgs/{org}/contacts/{id}/notes`                                             | `lead:write`                                            |
| `contacts.notes.edit(id, noteId, body)`               | `PUT /orgs/{org}/contacts/{id}/notes/{noteId}`                                     | `lead:write`                                            |
| `contacts.notes.delete(id, noteId)`                   | `DELETE /orgs/{org}/contacts/{id}/notes/{noteId}`                                  | `lead:write`                                            |
| `contacts.activities.log(id, input)`                  | `POST /orgs/{org}/contacts/{id}/activities`                                        | `lead:write`                                            |
| `contacts.activities.logCall/logEmail/logMeeting`     | `POST /orgs/{org}/contacts/{id}/activities`                                        | `lead:write`                                            |
| `contacts.emails.list(id)`                            | `GET /orgs/{org}/contacts/{id}/emails`                                             | `lead:read`                                             |
| `contacts.emails.send(id, input)` / `reply`           | `POST /orgs/{org}/contacts/{id}/emails`                                            | `lead:write`                                            |
| `leadEmails.get()`                                    | `GET /orgs/{org}/lead-emails`                                                      | `lead:read`                                             |
| `leadEmails.set(on)`                                  | `PUT /orgs/{org}/lead-emails`                                                      | `member:manage` (session)                               |
| **Tasks, deals, CRM**                                 |                                                                                    |                                                         |
| `tasks.list(params)`                                  | `GET /orgs/{org}/tasks`                                                            | `lead:read`                                             |
| `tasks.counts(params)`                                | `GET /orgs/{org}/tasks/counts`                                                     | `lead:read`                                             |
| `tasks.get(id)`                                       | `GET /orgs/{org}/tasks/{id}`                                                       | `lead:read`                                             |
| `tasks.create(input)`                                 | `POST /orgs/{org}/tasks`                                                           | `lead:write`                                            |
| `tasks.update(id, input)`                             | `PATCH /orgs/{org}/tasks/{id}`                                                     | `lead:write`                                            |
| `tasks.complete(id, input)` / `tasks.reopen(id)`      | `POST /orgs/{org}/tasks/{id}/complete`                                             | `lead:write`                                            |
| `tasks.delete(id)`                                    | `DELETE /orgs/{org}/tasks/{id}`                                                    | `lead:write`                                            |
| `deals.list(params)`                                  | `GET /orgs/{org}/deals`                                                            | `lead:read`                                             |
| `deals.pipeline(params)`                              | `GET /orgs/{org}/deals/pipeline`                                                   | `lead:read`                                             |
| `deals.get(id)`                                       | `GET /orgs/{org}/deals/{id}`                                                       | `lead:read`                                             |
| `deals.create(input)`                                 | `POST /orgs/{org}/deals`                                                           | `lead:write`                                            |
| `deals.update(id, input)`                             | `PATCH /orgs/{org}/deals/{id}`                                                     | `lead:write`                                            |
| `deals.move(id, stage)` / `win` / `lose`              | `PUT /orgs/{org}/deals/{id}/stage`                                                 | `lead:write`                                            |
| `deals.delete(id)`                                    | `DELETE /orgs/{org}/deals/{id}`                                                    | `lead:write`                                            |
| `crm.members()`                                       | `GET /orgs/{org}/crm/members`                                                      | `lead:read`                                             |
| **CRM email**                                         |                                                                                    |                                                         |
| `mail.settings()`                                     | `GET /orgs/{org}/mail`                                                             | `lead:read`                                             |
| `mail.domains.add(domain)`                            | `POST /orgs/{org}/mail/domains`                                                    | `integration:manage`                                    |
| `mail.domains.check(id)`                              | `POST /orgs/{org}/mail/domains/{id}/check`                                         | `integration:manage`                                    |
| `mail.domains.remove(id)`                             | `DELETE /orgs/{org}/mail/domains/{id}`                                             | `integration:manage`                                    |
| **Links**                                             |                                                                                    |                                                         |
| `links.list()`                                        | `GET /orgs/{org}/links` (every page)                                               | `link:read`                                             |
| `links.listPaged(params)`                             | `GET /orgs/{org}/links?cursor=`                                                    | `link:read`                                             |
| `links.get(id)`                                       | `GET /orgs/{org}/links/{id}`                                                       | `link:read`                                             |
| `links.create(input)`                                 | `POST /orgs/{org}/links`                                                           | `link:write` + `link:publish`                           |
| `links.bulkCreate(input)`                             | `POST /orgs/{org}/links/bulk`                                                      | `link:write` + `link:publish`                           |
| `links.update(id, input)`                             | `PATCH /orgs/{org}/links/{id}`                                                     | `link:write`                                            |
| `links.setTarget(id, target)`                         | `PUT /orgs/{org}/links/{id}/target`                                                | `link:publish`                                          |
| `links.setRouting(id, input)`                         | `PUT /orgs/{org}/links/{id}/routing`                                               | `link:publish`                                          |
| `links.archive(id)` / `links.restore(id)`             | `POST /orgs/{org}/links/{id}/archive` · `/restore`                                 | `link:publish`                                          |
| `links.enableQr(id)`                                  | `POST /orgs/{org}/links/{id}/qr`                                                   | `link:write`                                            |
| `links.setQrDesign(id, design)`                       | `PUT /orgs/{org}/links/{id}/qr-design`                                             | `link:write`                                            |
| `links.setFreshTap(id, on)`                           | `PUT /orgs/{org}/links/{id}/fresh-tap`                                             | `link:publish`                                          |
| `links.stats(id, params)`                             | `GET /orgs/{org}/links/{id}/stats`                                                 | `analytics:read`                                        |
| `links.features()`                                    | `GET /orgs/{org}/link-features`                                                    | `link:read`                                             |
| `links.qrSvg(id, options)`                            | `GET /orgs/{org}/links/{id}`, then drawn locally                                   | `link:read`                                             |
| `links.qrPng(id)`                                     | `GET /orgs/{org}/links/{id}`, then `GET /qr/{CODE}.png` (bytes)                    | `link:read`                                             |
| `links.qrPngUrl(code)`                                | (local: the public `GET /qr/{CODE}.png` address, zixip.to codes with QR on)        |                                                         |
| `links.names.add(input)`                              | `POST /orgs/{org}/names`                                                           | `link:publish`                                          |
| `links.names.remove(entryPointId)`                    | `DELETE /orgs/{org}/names/{entryPointId}`                                          | `link:publish`                                          |
| **Pages**                                             |                                                                                    |                                                         |
| `pages.list()`                                        | `GET /orgs/{org}/pages`                                                            | `page:read`                                             |
| `pages.get(id)`                                       | `GET /orgs/{org}/pages/{id}`                                                       | `page:read`                                             |
| `pages.create(input)`                                 | `POST /orgs/{org}/pages`                                                           | `page:write`                                            |
| `pages.update(id, input)`                             | `PUT /orgs/{org}/pages/{id}`                                                       | `page:publish`                                          |
| `pages.editShop/editMenu/editForm(id, …)`             | `GET /orgs/{org}/pages/{id}`, then `PUT` it                                        | `page:read` + `page:publish`                            |
| `pages.setTheme(id, change)`                          | `GET /orgs/{org}/pages/{id}`, then `PUT` it                                        | `page:read` + `page:publish`                            |
| `pages.setStatus(id, status)` / `archive` / `restore` | `PUT /orgs/{org}/pages/{id}/status`                                                | `page:publish`                                          |
| `pages.versions(id)`                                  | `GET /orgs/{org}/pages/{id}/versions`                                              | `page:read`                                             |
| `pages.restoreVersion(id, versionNo)`                 | `POST /orgs/{org}/pages/{id}/versions/{versionNo}/restore`                         | `page:publish`                                          |
| `pages.stats(id, params)`                             | `GET /orgs/{org}/pages/{id}/stats`                                                 | `analytics:read`                                        |
| `pages.clicks(id, params)`                            | `GET /orgs/{org}/pages/{id}/clicks`                                                | `analytics:read`                                        |
| `pages.responses.list(id)`                            | `GET /orgs/{org}/pages/{id}/responses`                                             | `lead:read`                                             |
| `pages.responses.summary(id)`                         | `GET /orgs/{org}/pages/{id}/responses/summary`                                     | `lead:read`                                             |
| `pages.responses.exportCsv(id)`                       | `GET /orgs/{org}/pages/{id}/responses.csv`                                         | `lead:export` (session)                                 |
| `assets.upload(file)`                                 | `POST /orgs/{org}/assets` (raw body)                                               | `page:write`                                            |
| **Sites**                                             |                                                                                    |                                                         |
| `sites.list()`                                        | `GET /orgs/{org}/sites`                                                            | `page:read`                                             |
| `sites.get(id)`                                       | `GET /orgs/{org}/sites/{id}`                                                       | `page:read`                                             |
| `sites.create(input)`                                 | `POST /orgs/{org}/sites`                                                           | `page:publish`                                          |
| `sites.update(id, input)`                             | `PATCH /orgs/{org}/sites/{id}`                                                     | `page:publish`                                          |
| `sites.preview(id, { path, host })`                   | `POST /orgs/{org}/sites/{id}/preview`                                              | `page:read`                                             |
| `sites.archive(id)` / `sites.restore(id)`             | `PUT /orgs/{org}/sites/{id}/status`                                                | `page:publish`                                          |
| `sites.delete(id)`                                    | `DELETE /orgs/{org}/sites/{id}`                                                    | `page:publish`                                          |
| `sites.deploy(id, files, options)`                    | `POST …/site-files/check`, `PUT …/site-files/{sha256}`, `POST …/sites/{id}/deploy` | `page:publish`                                          |
| `sites.publish(input)`                                | `GET …/sites`, `POST …/sites` if new, then `sites.deploy`                          | `page:publish`                                          |
| `sites.publishVersion(id, versionNo)`                 | `POST /orgs/{org}/sites/{id}/versions/{versionNo}/publish`                         | `page:publish`                                          |
| `sites.stats(id, { days })`                           | `GET /orgs/{org}/sites/{id}/stats`                                                 | `analytics:read`                                        |
| `sites.missingFiles(hashes)`                          | `POST /orgs/{org}/site-files/check`                                                | `page:read`                                             |
| `sites.uploadFile(file, siteId)`                      | `PUT /orgs/{org}/site-files/{sha256}` (raw body)                                   | `page:publish`                                          |
| `deployDir(zixip, dir, options)` (`@zixip/sdk/node`)  | `sites.publish` with a folder's files                                              | `page:publish`                                          |
| `Zixip.forSite()` / `Zixip.siteMeta()`                | (local: the page's meta tags)                                                      | a hosted site's page                                    |
| `qrSvg(data, options)` (`@zixip/sdk/qr`)              | (local, no request)                                                                |                                                         |
| **Inventory and sales**                               |                                                                                    |                                                         |
| `products.list(params)`                               | `GET /orgs/{org}/products`                                                         | `page:read`                                             |
| `products.get(id)`                                    | `GET /orgs/{org}/products/{id}`                                                    | `page:read`                                             |
| `products.create(input)` / `update(id, input)`        | `POST /orgs/{org}/products`, `PATCH /orgs/{org}/products/{id}`                     | `page:publish`                                          |
| `products.delete(id)`                                 | `DELETE /orgs/{org}/products/{id}`                                                 | `page:publish`                                          |
| `products.stock.add(id, delta)` / `stock.set(id, n)`  | `POST /orgs/{org}/products/{id}/stock`                                             | `page:publish`                                          |
| `products.import(rows)` / `importCsv(text)`           | `POST /orgs/{org}/products/import`                                                 | `page:publish`                                          |
| `products.exportCsv()`                                | `GET /orgs/{org}/products/export.csv`                                              | `page:read`                                             |
| `products.createLabel(id)`                            | `POST /orgs/{org}/products/{id}/label`                                             | `page:publish`, `link:write`                            |
| `orders.list(params)` / `get(id)` / `summary(params)` | `GET /orgs/{org}/orders` · `/{id}` · `/summary`                                    | `lead:read`                                             |
| `orders.setStatus(id, status)`                        | `POST /orgs/{org}/orders/{id}/status`                                              | `lead:write`                                            |
| **Your data out**                                     |                                                                                    |                                                         |
| `exports.create()`                                    | `POST /orgs/{org}/exports`                                                         | `lead:read`, `link:read`, `page:read`, `analytics:read` |
| `exports.list()` / `get(id)`                          | `GET /orgs/{org}/exports`, `GET …/{id}`                                            | `lead:read`                                             |
| `exports.download(id)`                                | `GET /orgs/{org}/exports/{id}/download`                                            | `lead:read`                                             |
| `deals.exportCsv()` / `tasks.exportCsv()`             | `GET /orgs/{org}/deals/export.csv`, `GET /orgs/{org}/tasks/export.csv`             | `lead:read`                                             |
| `orders.exportCsv()`                                  | `GET /orgs/{org}/orders/export.csv`                                                | `lead:read`                                             |
| `pages.export(id)`                                    | `GET /orgs/{org}/pages/{id}/export.json`                                           | `page:read`                                             |
| **Analytics**                                         |                                                                                    |                                                         |
| `analytics.scans(params)`                             | `GET /orgs/{org}/stats`                                                            | `analytics:read`                                        |
| `analytics.breakdown(params)`                         | `GET /orgs/{org}/stats/breakdown`                                                  | `analytics:read`                                        |
| `analytics.events(params)`                            | `GET /orgs/{org}/stats/events`                                                     | `analytics:read`                                        |
| `analytics.exports.list({ from, to })`                | `GET /orgs/{org}/stats/exports`                                                    | `analytics:read`                                        |
| `analytics.exports.download(day)`                     | `GET /orgs/{org}/stats/exports/{day}`                                              | `analytics:read`                                        |
| **Domains**                                           |                                                                                    |                                                         |
| `domains.list()`                                      | `GET /orgs/{org}/domains`                                                          | `link:read`                                             |
| `domains.add(hostname)`                               | `POST /orgs/{org}/domains`                                                         | `integration:manage`                                    |
| `domains.verify(id)`                                  | `POST /orgs/{org}/domains/{id}/verify`                                             | `integration:manage`                                    |
| `domains.setRoot(id, rootUrl)`                        | `PUT /orgs/{org}/domains/{id}/root`                                                | `integration:manage`                                    |
| `domains.setUse(id, { use, pageId?, siteId? })`       | `PUT /orgs/{org}/domains/{id}/use`                                                 | `integration:manage`                                    |
| `domains.remove(id)`                                  | `DELETE /orgs/{org}/domains/{id}`                                                  | `integration:manage`                                    |
| **Webhooks**                                          |                                                                                    |                                                         |
| `webhooks.list()`                                     | `GET /orgs/{org}/webhooks`                                                         | `integration:manage`                                    |
| `webhooks.create(input)`                              | `POST /orgs/{org}/webhooks`                                                        | `integration:manage`                                    |
| `webhooks.update(id, input)`                          | `PUT /orgs/{org}/webhooks/{id}`                                                    | `integration:manage`                                    |
| `webhooks.delete(id)`                                 | `DELETE /orgs/{org}/webhooks/{id}`                                                 | `integration:manage`                                    |
| `webhooks.test(id)`                                   | `POST /orgs/{org}/webhooks/{id}/test`                                              | `integration:manage`                                    |
| `webhooks.deliveries.list(id)`                        | `GET /orgs/{org}/webhooks/{id}/deliveries`                                         | `integration:manage`                                    |
| `webhooks.deliveries.retry(id, deliveryId)`           | `POST /orgs/{org}/webhooks/{id}/deliveries/{deliveryId}/retry`                     | `integration:manage`                                    |
| `verifyWebhook(options)`                              | (local, no request)                                                                |                                                         |

Names: `links.names.add({ linkId, domainId, name: 'company' })` adds `apply.to/company` (with the
`apply.to` domain's id from `domains.list()`); names are never reused after removal.

Response envelopes: when a response wraps one object (`{ contact }`, `{ task }`), the method
returns the object itself; when it carries extra fields (plan limits, `canWrite`, `total`), the
method returns the whole response (lists: as a `Page`).

## Adding a resource (contributors)

1. Write `src/resources/<name>.ts`: a class extending `APIResource`, using `this.send(...)`,
   `this.getJson(...)` and `this.paginate(...)`; paths are relative to `/orgs/{org}` and built with
   the `path` tag so ids are encoded.
2. Register it in `src/client.ts` (a `readonly` field plus `new X(core)` in the constructor). For a member resource shared with tools, register it in `src/workspace-client.ts` and restrict the public types in `src/member.ts` to enabled routes.
3. Export it from `src/api.ts`, add tests with a mock `fetch`, and a row to the table above.

## Adding a browser module (contributors)

1. Write `src/browser/modules/<name>.ts`, exporting the plain functions pages call.
2. List it in `BROWSER_MODULES` in `src/browser/registry.ts`: `preload` (the selector that means a
   page uses it), `calls` (async functions `window.Zixip` gets), `sync` (functions that work once
   it's loaded) and, for modules that set themselves up from HTML, `auto`.
3. `bun run browser-script` regenerates `browser-script.gen.ts`; the size test keeps the core and
   each module in budget. Add a row to the [Browser modules](#browser-modules) table.

`bun run typecheck && bun test && bun run build`.

## Internal (signed-in Zixip app only)

These exist for Zixip's own app, with a signed-in session (`credentials: 'include'` + `orgId`), and
aren't part of the public API: `apiKeys` (`apikey:manage`), `billing` (`get` needs
`billing:read`, `checkout`/`portal`/`setAddOn(addOn, units)` `billing:manage`; owners only,
never a key; `get()` lists every add-on, the ones on sale and the units held), team management
(`team.invites`, `team.members`, `team.inviteLink`, `team.leave`, `member:manage`; `team.get()`
also answers a key with `link:read`), `transfers`, `claims`, `inventory` (partner tag
inventory) and `push` (the person's push notifications: `push.get()`, `subscribe(sub.toJSON())`,
`unsubscribe(endpoint)`, `removeDevice(id)`, `setMuted(kinds)`, `test()`; per person and device,
never a key). The `brand` option and `ut_live_…` keys are for a partner deployment.

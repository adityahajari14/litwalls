# Litwalls

A headless storefront for Litwalls — 300gsm matte posters, printed to order.

Next.js 16 (App Router) + Tailwind CSS v4 on the front, Shopify's **Headless**
sales channel on the back — Storefront API for products/cart, Customer
Account API for login. Checkout and account pages both hand off to
Shopify-hosted flows.

## Getting started

### 1. Install the Headless sales channel

In your Shopify admin: **Sales channels → add the "Headless" channel** (from
the Shopify App Store), then create a storefront inside it. This replaces the
older path of a bare custom-app Storefront token — Headless is required to
also get New Customer Accounts working.

Also confirm **Settings → Customer accounts** is set to **New customer
accounts** (not Classic).

### 2. Get the Storefront API token

Inside your Headless channel's storefront settings, copy the **Storefront API
access token**. This is public-scope by design — safe to send in a request
header, but there's no reason to ship it to the client, so it's only ever
read on the server.

### 3. Get the Customer Account API credentials

Same storefront, **Customer Account API settings**:

- **Credentials** section → copy the **Client ID** and **Client Secret**.
- **Application endpoints** section → copy the **Shop ID** shown there (this
  is what the OIDC discovery document is served from — it is *not* the same
  string as `SHOPIFY_STORE_DOMAIN`).
- Add a **callback URL**: `https://litwalls.in/account/callback` (must be
  HTTPS and publicly reachable — this will not work against `localhost`; you
  need either a deployed URL or a tunnel registered here to test the actual
  login redirect).

### 4. Configure the environment

Create `.env.local` in the project root (it is gitignored):

```bash
SHOPIFY_STORE_DOMAIN=your-store.myshopify.com
SHOPIFY_STOREFRONT_ACCESS_TOKEN=your_storefront_token

SHOPIFY_CUSTOMER_ACCOUNT_API_SHOP_ID=your_shop_id
SHOPIFY_CUSTOMER_ACCOUNT_API_CLIENT_ID=your_client_id
SHOPIFY_CUSTOMER_ACCOUNT_API_CLIENT_SECRET=your_client_secret
SHOPIFY_CUSTOMER_ACCOUNT_API_REDIRECT_URI=https://litwalls.in/account/callback

# Analytics — see "Shopify analytics" below. All three of these are public
# identifiers (they appear in any storefront's page source). Until
# NEXT_PUBLIC_SHOPIFY_SHOP_ID is set, every analytics event silently no-ops.
NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN=your-store.myshopify.com
NEXT_PUBLIC_SHOPIFY_SHOP_ID=your_numeric_shop_id
NEXT_PUBLIC_SHOPIFY_STOREFRONT_ID=your_storefront_id
NEXT_PUBLIC_SHOPIFY_CHECKOUT_DOMAIN=orders.litwalls.in
NEXT_PUBLIC_SHOPIFY_ANALYTICS_HAS_USER_CONSENT=true

# Third-party analytics — see "Meta Pixel & Google Analytics" below. All are
# public identifiers that ship in page source. Each integration no-ops when its
# var is unset, so leaving any of these blank just turns that tracker off.
NEXT_PUBLIC_META_PIXEL_ID=your_meta_pixel_id        # Meta Events Manager → Data sources
META_DOMAIN_VERIFICATION=your_meta_domain_token     # Meta Business → Brand safety → Domains
GOOGLE_SITE_VERIFICATION=your_google_token         # Search Console → HTML tag method
BING_SITE_VERIFICATION=your_bing_token             # Bing Webmaster Tools → HTML meta tag
NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXXXXX          # GA4 Admin → Data streams → web stream

# Shiprocket Checkout (Fastrr) — see "Fastrr checkout" below. Leave
# NEXT_PUBLIC_FASTRR_SELLER_DOMAIN blank and every button uses Shopify checkout.
NEXT_PUBLIC_FASTRR_SELLER_DOMAIN=litwalls.in        # the domain Shiprocket onboarded
FASTRR_API_KEY=your_fastrr_api_key                  # SECRET — server only
FASTRR_SECRET_KEY=your_fastrr_secret_key            # SECRET — server only
SHOPIFY_ADMIN_ACCESS_TOKEN=shpat_...                # SECRET — creates the Shopify order
SHOPIFY_WEBHOOK_SECRET=your_webhook_signing_secret  # optional: live catalogue pushes
CRON_SECRET=any_long_random_string                  # optional: the reconcile job
```

### 5. Run it

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. The catalogue and cart work locally; signing in
via `/account/login` needs the real callback URL above to complete (see step 3).

## How it fits together

| Path | What it does |
| --- | --- |
| `src/lib/shopify/client.ts` | Thin Storefront GraphQL client. Shopify answers `200 OK` on GraphQL errors, so the body is checked, not just the status. |
| `src/lib/shopify/queries.ts` | Every Storefront GraphQL document. Fragments are composed per-document so none is ever defined twice. |
| `src/lib/shopify/products.ts` | Catalogue reads, cached for an hour and tagged (`products`, `product:<handle>`, `collections`, `collection:<handle>`) so the catalogue webhook can refresh them sooner. |
| `src/lib/shopify/cart.ts` | Cart reads/mutations. The cart id lives in an `httpOnly` cookie. |
| `src/lib/shopify/actions.ts` | Server Actions the UI calls: add, update quantity, remove. |
| `src/lib/customer-account/discovery.ts` | Discovers the Customer Account API's OAuth endpoints from `/.well-known/openid-configuration` rather than hardcoding them. |
| `src/lib/customer-account/oauth.ts` | Authorization URL, code-for-token exchange, refresh, logout URL. Confidential client (HTTP Basic with a client secret) — no PKCE, since this is a real backend, not a public/SPA client. |
| `src/lib/customer-account/session.ts` | Access/refresh tokens live in an `httpOnly` cookie. `getValidAccessToken()` transparently refreshes an expired token. |
| `src/app/account/login/route.ts` | Redirects to Shopify's hosted login, stashing `state`/`nonce` in short-lived cookies for CSRF/replay protection. |
| `src/app/account/callback/route.ts` | Verifies `state`, exchanges the code, verifies the `nonce` inside the returned `id_token`, creates the session. |
| `src/app/account/logout/route.ts` | `POST` only (the Sign out button is a form): clears the session and redirects through Shopify's `end_session_endpoint` with a 303. A `GET` just goes back to `/account`, so a link prefetch can never sign anyone out. |
| `src/lib/customer-account/customer.ts` | Fetches the signed-in customer's profile, order history, one order (`getOrder`) and saved addresses (`getProfile`). Returns `null` when signed out rather than throwing. |
| `src/lib/customer-account/actions.ts` | Server Actions for the Profile and Addresses tabs: change name, add/edit/remove an address, make one the default. |
| `src/app/account/{page,orders/[id],addresses,profile}` | The account area: orders list with status badges and **Buy again**, an order page (progress, courier tracking, items, summary, delivery address), the address book and the name form. |
| `src/app/track` + `src/lib/order-lookup.ts` | Order lookup without signing in, by order number + phone. See below. |

### Notes for whoever works on this next

- **Products have no variants.** Each has a single default variant, which is
  what the Cart API takes as its merchandise id. The PDP therefore renders no
  size selector. If you add options in Shopify, `src/app/products/[handle]`
  needs an option picker before it will work.
- **The catalogue is statically prerendered** with a 1-hour revalidate
  (product share images: 1 day). Shopify's product and collection webhooks
  (`src/app/api/fastrr/catalog-webhook`) mark the changed product or collection
  stale at once, so edits don't wait out the hour. The cart and the customer
  session are both read on the client/at request time so that reading their
  cookies doesn't force every route to render dynamically.
- **Keep Vercel ISR writes down.** Every rebuild of a cached page is a billed
  write (a product page is about 85 units of 8 KB), and the Hobby plan allows
  200K per 30 days. So: never call `revalidatePath("/", "layout")` from cart
  actions (the cart is read in the browser; it only threw away every page's
  cache), keep every fetch a page reads at least as long as the catalogue
  window (a page rebuilds as often as its shortest fetch), and keep webhook
  refreshes narrow (`product:<handle>`, not the whole catalogue).
- **A stale cart cookie is not an error.** Shopify returns `cart: null` for an
  expired or completed cart; `addItem` quietly starts a new one.
- **`fetch` is not cached by default** in this Next.js version — caching is
  opt-in per request via `revalidate`.
- **The Customer Account API's auth header is the raw access token**, not
  `Bearer <token>` — that's Shopify's documented format, not a bug.
- **Customer Account API version is `2026-04`** (`CUSTOMER_ACCOUNT_API_VERSION`
  in `src/lib/shopify/env.ts`). Queries are written against the schema bundled
  in `@shopify/hydrogen-react` (`customer-account.schema.json`).
- **Never link to `/account/login` or `/account/logout` with `<Link>`.** Both
  are route handlers with side effects, and `<Link>` prefetches in production.
  Use a plain `<a>` for login and a `POST` form for logout.
- **Sign-in is by emailed code only.** A customer who checked out with just a
  phone number can't sign in (SMS sign-in isn't available to this store), so
  `/track` looks orders up by order number + phone instead. The Admin API
  won't return customer phone numbers on the Basic plan, so the phone is
  checked against the order's own data: the `Phone` attribute on Fastrr
  orders, and the Razorpay order (`razorpay_order_id` attribute) for Magic
  Checkout orders. POS orders have neither, so they can't be looked up.
  The lookup shows status, items and tracking but never the address or the
  uploaded artwork; it's limited to 8 tries per IP per 10 minutes (in memory,
  per server instance) and answers wrong guesses with one generic message.
- This was built against Shopify's documented OAuth shapes on 2026-07-09
  without a live Headless channel to test against. The token exchange, nonce
  verification, and refresh logic are implemented per spec, but the actual
  redirect round-trip has not been driven against a real store — test that
  once the env vars above are real and the site is reachable at the
  registered callback URL.

## Shopify analytics

A headless storefront gets no analytics for free. Shopify's own event tracking
normally rides in on the Online Store theme's `trekkie` script; this app
replaces the Online Store, so nothing loads it and Shopify sees no sessions,
no traffic sources and no funnel — only orders, which are recorded by checkout
on Shopify's own domain. That gap is why Admin can show revenue while showing
zero visits.

`@shopify/hydrogen-react` closes it. It works outside Hydrogen, and we use
three pieces of it:

| File | What it does |
| --- | --- |
| `src/lib/analytics/config.ts` | Reads the four `NEXT_PUBLIC_` vars. `isConfigured()` gates every event, so a missing var degrades to silence rather than a crash. |
| `src/components/analytics/shopify-analytics.tsx` | Mounted once in the root layout. `useShopifyCookies` keeps the `_shopify_y`/`_shopify_s` cookies alive; a `usePathname` effect fires `PAGE_VIEW_2` per navigation. (Not `PAGE_VIEW`: that one also emits a product/collection "rendered" event from the page type, which double-counted every product and collection page alongside the explicit views below.) |
| `src/lib/analytics/shopify.ts` | `PRODUCT_VIEW` (PDP), `COLLECTION_VIEW`, `SEARCH_VIEW`, and `ADD_TO_CART`, after the mutation succeeds and carrying Shopify's real cart id. Sent from `<AddToCart>`, `<ProductCard>`, the custom upload form, the cart drawer's "+" and Buy again (`trackCartLinesAdd`). The automatic free gift is not a customer add and is not counted. |
| `src/lib/shopify/cart.ts` | Every cart mutation sends the shopper's visitor ids the way Hydrogen's own cart does: `Shopify-Storefront-Id`, `Shopify-Storefront-Y` / `X-Shopify-UniqueToken` (from `_shopify_y`) and `Shopify-Storefront-S` / `X-Shopify-VisitToken` (from `_shopify_s`). Without them Shopify most likely can't join a cart to a session: "Added to cart" in Admin was zero until these were sent. Only cart calls send them: the cached catalogue reads must not vary per visitor. |

**Checkout funnel steps are not Shopify's to see.** Checkout runs on Razorpay
Magic Checkout (Fastrr as the fallback), not Shopify's checkout, so Shopify
Analytics will keep showing "Reached checkout" and "Completed checkout" near
zero even though orders arrive. Orders and sales still show, since the order
is created in Shopify. Use GA4 and Meta (`begin_checkout` /
`InitiateCheckout`, `purchase`) for that part of the funnel. The cookie
stitching below only matters if Shopify's own checkout is used again.

### Getting the two IDs

Both live in Shopify admin under **Sales channels → Headless → your
storefront**:

- **`NEXT_PUBLIC_SHOPIFY_SHOP_ID`** — the numeric shop ID, under *Customer
  Account API settings → Application endpoints*. This is the same value as
  `SHOPIFY_CUSTOMER_ACCOUNT_API_SHOP_ID`. Either the bare number or the full
  `gid://shopify/Shop/<id>` form works; the code normalizes it.
- **`NEXT_PUBLIC_SHOPIFY_STOREFRONT_ID`** — shown on the storefront's own
  settings page. Optional, but without it Shopify can't attribute events to
  this particular headless storefront.

### The checkout domain is load-bearing

Shopify stitches a browsing session to a checkout session by matching the
`_shopify_y` and `_shopify_s` cookies. A browser will not send cookies set on
`litwalls.in` to `*.myshopify.com` — different registrable domains — so if
checkout lives on the myshopify domain, **every conversion arrives
unattributed no matter how correct the event code is.**

Checkout must therefore be served from a subdomain of the storefront's domain
(`orders.litwalls.in`), so both share the `litwalls.in` parent that
`useShopifyCookies` scopes the cookies to. Set
`NEXT_PUBLIC_SHOPIFY_CHECKOUT_DOMAIN` to match whatever Shopify actually
redirects to — if it disagrees with the real `checkoutUrl` host, attribution
breaks silently.

### Verifying it

Events are fire-and-forget: failures are swallowed (logged only in dev), so
"no errors in the console" proves nothing. To check:

1. Load a product page with the env vars set.
2. In devtools **Network**, filter for `monorail`. You want `POST`s to
   `/.well-known/shopify/monorail/unstable/produce_batch` returning `2xx` —
   one on navigation, one more for the product view.
3. In **Application → Cookies**, confirm `_shopify_y` and `_shopify_s` exist
   and are scoped to `litwalls.in`, not the myshopify domain.
4. Shopify Admin → Analytics lags; allow a few hours before concluding
   anything from an empty dashboard.

Consent is opt-out here (`HAS_USER_CONSENT` defaults true). If you add a
cookie banner, set `NEXT_PUBLIC_SHOPIFY_ANALYTICS_HAS_USER_CONSENT=false`
until the visitor accepts, and note that `marketingAllowed` currently follows
the same flag.

### Reviews

There are none, deliberately. `<Reviews />` renders nothing until it is passed
real reviews, and product cards show no star rating. Wire it to a reviews app
(Judge.me, Loox) or a Shopify metafield rather than reintroducing placeholder
ratings.

## Meta Pixel & Google Analytics

> **Always send events through `fbq()` / `gtag()` in `meta-pixel.ts` and
> `google-analytics.ts`, never `window.fbq?.()` directly.** On a full page load
> a component can mount before the base script has defined those globals, and
> the optional call then does nothing. That lost the browser's Purchase (Meta
> and GA4) on every Magic Checkout order until 2026-12-25. The helpers hold
> calls until the script is there (`when-ready.ts`).

Same problem as Shopify analytics, same shape of fix: a headless storefront
loads no marketing tags for free, so the Meta Pixel and GA4 are installed by
hand and fire the same events the Shopify tracker does. All three run side by
side from the root layout.

### The storefront half (this app)

| File | What it does |
| --- | --- |
| `src/lib/analytics/meta-config.ts` / `google-config.ts` | Read `NEXT_PUBLIC_META_PIXEL_ID` / `NEXT_PUBLIC_GA_MEASUREMENT_ID`. Each `is…Configured()` gates its events — an unset var turns that tracker off, nothing crashes. |
| `src/components/analytics/meta-pixel.tsx` / `google-analytics.tsx` | Mounted once in the layout's analytics `<Suspense>` boundary. Inject the base script and send the first page view. Later navigations are sent by each tool's own history watcher: Meta's fbevents (so no `fbq.disablePushState`: fbevents drops any manual repeat `PageView`) and GA4's enhanced measurement ("page changes based on browser history events", which must stay on; sending our own as well counted every navigation twice). |
| `src/components/analytics/contact-clicks.tsx` | One document-level listener for email / WhatsApp / phone links: Meta `Contact` + GA4 `contact`, or `Lead` + `generate_lead` on `/bulk`. Nothing about the address or number is sent. |
| `src/lib/checkout/razorpay-checkout.ts` (`magicFunnelListener`) | Magic Checkout's `mx-analytics` step events → GA4 / Meta funnel events (table below). Only amounts and step names are forwarded; the payload's phone, email and address never are. |
| `src/lib/analytics/clarity-config.ts` / `src/components/analytics/microsoft-clarity.tsx` | Microsoft Clarity (session recordings, heatmaps). The project id is in the code, not an env var, and it only runs on `litwalls.in`. Anything new that shows a customer's details or uploaded photo needs `data-clarity-mask="true"`; a link to something private needs `PrivateLinkButton`, because Clarity records the address of every link clicked. |
| `src/lib/analytics/meta-pixel.ts` / `google-analytics.ts` | The event helpers — one call per semantic event, fanned out from the same spots that already call the Shopify tracker. |
| `src/components/analytics/{product,collection,search}-view.tsx` | Server pages can't touch `window`, so these `useEffect`-only components fire the view events for all three trackers at once. |
| `src/lib/analytics/ga-linker.ts` | Appends `?ga_cid=…&ga_sid=…` to the checkout URL so GA4 can join the purchase (fired on Shopify's domain) to the session that earned it. See the custom pixel below. |

What fires where — every row hits all three trackers unless noted:

| Customer action | Shopify | Meta | GA4 |
| --- | --- | --- | --- |
| Any navigation | `PAGE_VIEW` | `PageView` | `page_view` |
| Product page | `PRODUCT_VIEW` | `ViewContent` | `view_item` |
| Collection page | `COLLECTION_VIEW` | `ViewCategory`¹ | `view_item_list` |
| Search results | `SEARCH_VIEW` | `Search` | `search` + `view_item_list` |
| Add to cart | `ADD_TO_CART` | `AddToCart` | `add_to_cart` |
| Cart drawer: + / − / remove | — | `AddToCart` (+ only) | `add_to_cart` / `remove_from_cart` |
| Opens the cart drawer | — | — | `view_cart` |
| Taps email / WhatsApp / phone | — | `Contact` (`Lead` on /bulk) | `contact` (`generate_lead` on /bulk) |
| Clicks "Checkout" | — | `InitiateCheckout` | `begin_checkout` |
| Magic: address confirmed | — | — | `add_shipping_info`³ |
| Magic: taps pay | — | `AddPaymentInfo`³ | `add_payment_info`³ |
| Magic: payment fails / popup closed | — | — | `checkout_payment_failed` / `checkout_abandoned`³ |
| Magic or Fastrr order placed | — | `Purchase` | `purchase` (on `/checkout/complete`) |
| Shopify checkout: payment details | native | `AddPaymentInfo`² | `add_payment_info`² |
| Shopify checkout: order placed | native | `Purchase`² | `purchase`² |

¹ A custom event — Meta has no standard one for category pages. ² Fired by the
Shopify custom pixel, not this app (next section); only for the Shopify-checkout
fallback. ³ From Magic Checkout's `mx-analytics` events, once per opening.
`payment_initiated` is only counted after `payment_page_reached`, because
Razorpay sends it for UPI while the popup loads, when it draws the QR code.
Razorpay's own GA / Facebook integrations (Magic Checkout → Settings →
Analytics Settings) must stay disabled, or these and Purchase double up.

### The checkout half (`shopify/custom-pixel.js`)

Everything from "enters payment details" down happens on
`orders.litwalls.in`, Shopify's hosted checkout, which this app never renders.
`shopify/custom-pixel.js` covers exactly that gap and nothing above it, so no
event is double-counted.

Install it: **Shopify admin → Settings → Customer events → Add custom pixel**,
paste the whole file, Save, Connect. It reads the two IDs from constants at
the top — update them there if they ever change. `shopify/README.md` has the
full walkthrough and the verification steps.

For Meta, the sturdier alternative is the **Facebook & Instagram sales
channel**: it sends `Purchase` through the Conversions API (server-side, with
identity matching and de-duplication against the `eventID` the custom pixel
already sets). If you add the channel, delete the `fbq` blocks from the custom
pixel so Meta doesn't count each purchase twice; keep the pixel for GA4.

### Meta Conversions API (`src/lib/analytics/meta-capi.ts`)

Magic and Fastrr orders also send `Purchase` from the server, so an ad blocker
or a closed tab doesn't lose the sale. Same `event_id` as the browser's
`eventID` (the Shopify order id), so Meta keeps one. It goes out after the
response (`after()`), with the buyer's email, phone, city, state and PIN code
SHA-256 hashed, plus IP, user agent and the `_fbp` / `_fbc` cookies. The
Shopify-checkout fallback is not covered (only the custom pixel reports it).

- `META_CAPI_ACCESS_TOKEN` — Events Manager → the pixel → Settings →
  Conversions API → Generate access token. Server-only; unset turns CAPI off.
  Redeploy after adding it.
- `META_CAPI_TEST_EVENT_CODE` — optional, from Events Manager → Test events.
  While set, every server Purchase goes to Test events only; remove it after
  checking.

The pixel's traffic permissions allow only `litwalls.in` and its subdomains,
so events from `litwalls.vercel.app` and localhost are dropped by Meta.

### Setup checklist

1. **Env vars** (`.env.local`, all public, all already listed in step 4):
   `NEXT_PUBLIC_META_PIXEL_ID`, `META_DOMAIN_VERIFICATION`,
   `NEXT_PUBLIC_GA_MEASUREMENT_ID`.
2. **Meta domain verification** — Meta Business Settings → Brand safety →
   Domains → add `litwalls.in`. The `META_DOMAIN_VERIFICATION` token is
   rendered into `<head>` as `<meta name="facebook-domain-verification">` by
   `src/app/layout.tsx`. Deploy, then click Verify.
3. **GA4 data stream** — Analytics admin → Data streams → Web → stream for
   `https://litwalls.in`. Copy its Measurement ID (`G-…`) into the env var and
   into `shopify/custom-pixel.js`. Under **Configure tag settings → Configure
   your domains**, list both `litwalls.in` and `orders.litwalls.in`.
4. **Custom pixel** — install `shopify/custom-pixel.js` (above).
5. **Checkout domain** — the `_shopify_y` cookie note from the Shopify
   analytics section applies here too: checkout on `orders.litwalls.in`, not
   the myshopify domain, or attribution breaks for all three trackers.

### Consent

The Meta Pixel and GA4 load unconditionally (no consent gate), matching the
current Shopify-analytics default. If a banner is added, gate each tracker at
its component mount — `meta-pixel.tsx` / `google-analytics.tsx` both already
call out where — rather than deep in the event helpers.

## Product sizes

Every product in the store today is a single variant (`Default Title`) at one
price, so the product page shows **no size selector** — there is nothing to
choose. The page already supports sizes: a `<fieldset>` of size cards appears
automatically once a product carries more than one variant.

To turn it on, in Shopify admin add a product option named exactly **`Size`**
(matched by `SIZE_OPTION` in `src/lib/shopify/types.ts`) with the values
**`A5`**, **`A4`**, **`A3`**, **`13″ × 19″`** — use those exact strings so the
selector can pair each one with its millimetre dimensions. Price each variant
to match `src/lib/pricing.ts` (`A5` ₹79 / `A4` ₹99 / `A3` ₹139 / `13″ × 19″`
₹149). The card grid, the "from ₹X" copy, the per-size price, and the
`AggregateOffer` JSON-LD all switch on from there.

Inventory tracking is optional. When a variant's `quantityAvailable` is `0` or
unknown (the current state of the whole catalogue), the page treats it as
"no known limit" — the quantity stepper is uncapped and no scarcity line is
shown. Turn on tracking only if you want real "Only N left" messaging, and make
sure the Storefront token has the `unauthenticated_read_product_inventory`
scope.

### White border or none

Single posters and the Custom Poster offer **White border** (the standard) or **No
border**. It is a line attribute, not a variant (`src/lib/poster-border.ts`), so
prices, stock and bundles are untouched. Only `Border: No border` is ever written; an
order line without it has a border. Studio reads it to place the cut marks, and its
`npm run check:drift` compares the wording. The two example pictures are in
`public/brand/poster-border/`.

## Discounts

The codes and thresholds live in `src/lib/offers.ts`; what exists in admin
must match it exactly. Where it doesn't, the storefront degrades quietly — it
applies a code, Shopify reports `applicable: false`, and the cart is
unchanged. Nothing breaks, but the offer silently does nothing.

**Run `node scripts/sync-discounts.mjs` to see whether Shopify matches.** It
reports only; `--apply` makes the changes. It is a one-time setup (and a check):
adding products or collections needs no script, see "New products" below.

### The one rule that shapes everything

**One single poster bundle plus one split set bundle per order.** The site keeps
to this itself (`BUNDLE_LIMIT` in `offers.ts`; `"per-order"` makes it one
bundle in total): `syncCartDiscounts` puts only the bundle that saves the most
on the cart. Shopify would stack every bundle code it is given (26 posters got
buy 6 get 12 *and* buy 4 get 3), but Razorpay applies only one per poster type,
so checkout charged more than the cart showed (found 2026-12-25).

An order-level discount is a different class and *does* stack — but the site
never applies one itself. There are none live: `LIT100` was retired on
2026-12-19 and removed from the site (see "Coupons are entered at checkout").

Bundle codes are named `BUY{pay}GET{free}FREE` rather than
`BUY{pay}FOR{total}` — the original naming (`LIT4FOR7`) reads backwards, like
paying for 7 to get 4. A discount code should say what it does on its own,
before anyone reads the fine print.

### How a buy-X-get-Y actually applies

Two behaviours, both verified on the live store, that the cart logic is built
around:

- **The free posters have to be in the cart.** Shopify never adds them. "Buy
  4, get 3 free" does nothing at four, five or six posters; it applies at
  seven, as four paid and three free. So a rung is claimable at its `total`,
  not its `pay` count — `claimableBundles` in `offers.ts` — and the cart
  nudge counts down to the full set.
- **It is all or nothing.** Six posters with `BUY5GET5FREE` is not "one
  free"; it is inapplicable until there are ten. The best claimable rung is
  put on the cart, and the next best if Shopify refuses it.

### What to create

| Code | Type | Setup | Status |
| --- | --- | --- | --- |
| `BUY4GET3FREE` | Buy X get Y | Buy 4 → get 3 free (100% off) | ✅ live |
| `BUY5GET5FREE` | Buy X get Y | Buy 5 → get 5 free | ✅ live |
| `BUY6GET12FREE` | Buy X get Y | Buy 6 → get 12 free | ✅ live (paused 2026-11-17 to 11-25) |
| `BUY10GET26FREE` | Buy X get Y | Buy 10 → get 26 free | ✅ live (paused 2026-11-17 to 11-25) |
| `SPLITBUY2GET2FREE` | Buy X get Y | Buy 2 split sets → get 2 free | ⏳ create in admin before deploying |
| ~~`SPLITBUY1GET2FREE`~~ | — | Buy 1 split set → get 2 free, replaced 2026-12-16 | retired, deactivate after deploying |
| `SPLITBUY3GET4FREE` | Buy X get Y | Buy 3 split sets → get 4 free | ⏳ create in admin before deploying |
| ~~`SPLITBUY2GET6FREE`~~ | — | Buy 2 split sets → get 6 free, replaced 2026-12-16 | retired, deactivate after deploying |
| ~~`SPLITBUY2GET1FREE`~~ | — | Buy 2 split sets → get 1 free, ran 2026-11-17 to 11-25 | retired, deactivated |
| ~~`LIT100`~~ | — | ₹100 off, minimum ₹499; removed from the site 2026-12-19 | retired, deactivate in Shopify admin and in Fastrr → Settings → Discounts |

Codes marked ✅ were created via the Admin API on 2026-08-20. Their *scope* is
what `scripts/sync-discounts.mjs` sets.

Notes that cost an hour to rediscover:

- **BXGY cannot target "all products."** Shopify rejects it. The codes point at
  two unpublished collections instead, `bundle-single-posters` and
  `bundle-split-sets`.
- **Tag searches ignore case.** `tag:split` also matches ordinary posters
  with a descriptive "Split" tag, and `tag:custom` matches "Custom". The
  markers are `Split Poster` / `split` and the lowercase `custom`;
  `isCustomProduct` / `isSplitProduct` in `src/lib/product.ts` re-check every
  tag search exactly. A plain "Split" tag alone is not a marker.
- **Set `combinesWith`** on every discount: tick *order discounts* on the
  bundles. All live codes already have this set correctly.

### New products

`bundleLadderFor` (`lib/bundle-ladder.mjs`) decides from a product's tags which
bundle it counts toward: `Split Poster` or `split` is a split set, a `custom`
print pack, `free-gift` or `accessory` counts toward neither, and everything
else is a single poster. The cart and the two Shopify lists both use that rule.

The lists are kept up to date by the product webhook
(`/api/fastrr/catalog-webhook`) and, in case one is missed, a daily job
(`/api/catalog/sync`, needs `CRON_SECRET`). So the only things to do for a new
product are to tag split sets `Split Poster`, tag anything that is not a poster
`accessory`, and add the usual category tag so shoppers can find it.

### The free gift

Orders paying ₹798 or more (after bundle discounts and codes) get one pack of 5
photo prints, on top of any offer. The pack is the ordinary product (Mini
pocket prints or Retro prints, "Set of 5"), marked with a `_gift` line
attribute. The cart adds it on its own once the order qualifies, and a
site-applied discount code (`GIFT_CODE` in `lib/gift-code.ts`) takes its price
off, so it shows struck through like a free bundle item. The customer then adds
5 photos to it in the cart, one per print, each opening in the crop editor. All
5 are required (`setGiftPhotos` refuses fewer), and the saved set reopens with
Replace and Remove on each photo.

`enforceGift` (`lib/shopify/cart.ts`) keeps one pack at most, removes it if the
order stops qualifying, and runs on every cart change. A poster added that
moves the cart to a bigger bundle can bring it under ₹798, and then the gift
comes out. Its photos are kept (the `_gift_photos` cart attribute) and return
with it if the order qualifies again. Removing the pack is remembered, so it
does not come back on its own; picking a pack again brings it back, photos
included. If Shopify ever charges for the pack, the cart removes it rather than
charge. Starting a checkout checks the ₹798 rule once more. At checkout, a pack
without all 5 photos is offered "Add photos" or "Continue without them".

**The gift code is a secret, not a rule.** Neither Shopify nor Razorpay can hold
it to ₹798 after bundles: both count a minimum on the gift products alone. So
anyone who knew it could type it on an order with a 5-pack in it. It is kept
unknown instead: `lib/gift-code.ts` is server-only, and the cart the browser
reads shows `free-gift` in its place. Razorpay's checkout still shows the code:
Razorpay names each coupon after the Shopify title it had when Razorpay first
synced it and ignores later renames, so the gift's coupon kept the code as its
name when the title became "FREE PHOTO PRINTS". `RAZORPAY_COUPON_NAMES` in
`razorpay-actions.ts` must match Razorpay's names (Magic Checkout → Coupons →
All Coupons), not Shopify's titles.

Bundles must be allowed to combine with product discounts for the gift code to
apply next to them.

Switching a store over: run `node scripts/sync-discounts.mjs --apply` (bundle
lists, bundle codes, the gift code; safe with the old site still live),
deploy, then run it again with `--gift` to switch off the old automatic gift
discount. The code takes off the pack price it found when it was created
(₹99). If you change a pack's price, change the code's amount in Shopify admin
to match.

### Coupons are entered at checkout

The cart has no coupon field and the site advertises no coupon code; the
promotion is the bundle ladders. `syncCartDiscounts` keeps nothing on the cart
but the codes the site owns, and a cart still holding a code from before is
cleaned when it is loaded (`fetchCart`) and again before a Fastrr checkout is
signed. A coupon created in Fastrr's dashboard (Settings → Discounts) would
still be accepted at the Fastrr checkout; on Shopify's own checkout, codes are
typed into Shopify's discount field.

`LIT100` (₹100 off ₹499+) was removed from every page, the cart, `llms.txt`
and the FAQ on 2026-12-19. The codes themselves still exist in Shopify and
Fastrr until someone deactivates them.

### How the cart uses them

`syncCartDiscounts` runs after every add, quantity change and removal. It
works out which rungs the basket can claim, puts those codes on the cart, and
removes them if the basket shrinks. Any other code is dropped: the cart only
holds the ones in `MANAGED_DISCOUNT_CODES`.

`enforceGift` runs after it, withdrawing a gift the basket no longer earns.

Everything displayed is Shopify's own number. `cartDiscountTotal` derives the
saving as full price minus `cost.totalAmount`, because the two discount
classes report themselves in different places: a BXGY lands on the line (and
Shopify splits the line in two to do it), while an order discount only moves
the cart total.

## Custom prints

`/custom/<handle>` is the upload page for the four customer-artwork products
(`lib/custom-products.ts`). What happens to the image:

1. **Picked and framed in the browser.** The preview is the print: the frame is
   the paper's shape at the chosen size. **Adjust** lets the customer drag,
   zoom and rotate (`components/custom/artwork-editor.tsx`). Print-quality
   warnings are judged on the part they framed, not the whole file — zooming in
   on a face can turn a sharp photo into a soft print, and the page says so.
2. **Rendered to the crop.** On "Add to cart" the framing is baked into a JPEG
   (`lib/artwork-edit.ts`), so the printer has no cropping decision to make.
   An image that already fits and was not touched is sent as it was picked. If
   a browser cannot render the crop, the original is sent with a `Crop` line
   property describing it in words.
3. **Uploaded straight to Shopify**, not through this server, then registered
   as a permanent file (`fileCreate`). This step is the one that used to be
   missing: the upload target is a temporary bucket, and its address was being
   put on the order.
4. **Added to the cart** with the file's `cdn.shopify.com` address as the
   `Artwork` line property.

**Photo sets** (Retro Prints, Mini Pocket Prints) are printed from one photo
per print, so a "Set of 10" takes 10 photos (`photoCountFor`). The page shows
a slot for each (`components/custom/photo-set-picker.tsx`); several can be
picked or dropped at once, and each opens in the same crop editor in turn.
They go on the line as `Artwork`, `Artwork 2` … `Artwork 10` (with `Crop n`
where needed), the same as the free gift's photos. `addCustomUpload` reads the
set size from the variant and refuses a line with the wrong number of photos.

A customer can add more photos than one pack holds (up to `MAX_SET_PHOTOS`,
30). `planPacks` (`lib/custom-products.ts`) then picks the cheapest packs that
take them all, priced from the real variants: 7 photos make a Pack of 10, 13
make a Pack of 10 + a Pack of 5. The pack-size buttons follow the plan, the
page says how many photos the last pack still needs (or how many to remove to
drop it), and every pack must be full before Add to cart. Each pack becomes its
own cart line, all added in one `cartLinesAdd`, so Studio prepares each like
any other set. The stepper under the photos is **copies of every print**: it
is the quantity of every pack line (at most `MAX_SET_COPIES`, 10).

**Several posters at once.** The Custom Poster and the Custom Split Poster
(`takesManyImages`) also take several images in one go, up to `MAX_POSTERS`
(10): picked together, dropped together, or added with "Add another image"
after the first. Each image is its own poster at the size picked, shown in the
same grid and crop editor as a photo set (with the panel lines on a split), and
becomes its own cart line; the stepper is then copies of each poster. One image
keeps the usual single flow with its wall preview.

**Changing things from the cart.** Each line with a size can switch size in
place (`sizeChoices` in `lib/cart-sizes.ts`, carried out by `changeLineSize`),
keeping its quantity, artwork and note. A custom poster only offers sizes of
the same shape as its crop (A5, A4 and A3 swap freely; 13″ × 19″ needs a new
upload), and photo sets and the free gift keep their size. If Shopify has
split the item into a paid line and a free one for a buy-X-get-Y offer, both
change together. Every custom line's artwork opens large with **Preview**
(`components/cart/line-artwork.tsx`). The crop itself is only set on the
product page, not in the cart.

Every upload therefore appears in Shopify admin under **Content → Files**, as
"Customer artwork". Download the print file from there or from the link on the
order. Files are created when a customer adds to cart, so abandoned carts leave
files behind; they can be deleted from that page.

**A custom print cannot be in a cart without artwork.** Product cards link to
the upload page instead of offering a quick add, and the server enforces it
regardless: `artlessCustomLines` (`lib/shopify/cart.ts`) removes any custom
line with no `Artwork`, on every add and every cart read. The free gift has
its own rule, `enforceGift`.

## Razorpay Magic Checkout (the default checkout)

With `NEXT_PUBLIC_RAZORPAY_KEY_ID` set, `startCheckout` tries Razorpay Magic
Checkout first; if any Razorpay call fails it carries on to Fastrr, then
Shopify, in the same click. `NEXT_PUBLIC_CHECKOUT_PROVIDER=fastrr` turns Magic
off (its script is then not even loaded) and every click goes to Fastrr.

Razorpay reads the **Shopify cart itself** (so Shopify stays the price authority)
and creates the **Shopify order** when we call its `complete` endpoint. There is
no catalogue sync, no price spreading and no order webhook of ours involved.
The store is linked to Razorpay (custom app "MagicCheckout" in Shopify; the
Magic endpoints answer 200 since 2026-12-22).

Flow (code in `src/lib/checkout/razorpay-*`, `components/checkout/razorpay-*`):

1. `createRazorpayCheckout` (server action) syncs discounts, drops a gift with
   no photos, then `POST /v1/magic/checkout/shopify` (cart token + numeric ids
   + line properties) and `POST /v1/magic/order/shopify` (with `ga_id`,
   `fb_analytics`, `utm_parameters`, `analytics`) → a Razorpay `order_id`.
2. `razorpay-checkout.ts` opens Magic with `one_click_checkout: true`, the
   `order_id` and the cart's codes in `prefill` (see Discounts).
3. The SDK `handler` calls `completeRazorpayCheckout`, which checks the HMAC
   signature with `RAZORPAY_KEY_SECRET` and reads the payment
   (`GET /v1/payments/:id`: must belong to this order and not have failed),
   retries `POST /v1/1cc/shopify/complete` up to 3 times, clears the cart and
   hands the summary to `/checkout/complete?rzp=1` through `sessionStorage`.
   That page fires Meta `Purchase` / GA4 `purchase` once, keyed on the
   **Shopify order id**. If `complete` fails after payment the shopper lands on
   `/checkout/complete?rzp=pending&ref=pay_…`.

**Fastrr's script replaces `window.Razorpay`.** At its payment step Fastrr
loads Razorpay's *standard* `checkout.js`, which overwrites the Magic
constructor. `razorpay-script.tsx` therefore keeps Magic's constructor aside
(`window.__litwallsMagicRazorpay`) the moment `magic-checkout.js` loads, and
`razorpay-checkout.ts` only ever opens that one.

**Discounts** (checked in the live overlay, 2026-12-22). Razorpay does not take
codes from the Shopify cart by itself, so the codes Shopify marks applicable
are passed in `prefill`:

- One split bundle → `prefill.coupon_code` with the Shopify code, which is also
  Razorpay's name for it.
- One single poster bundle → `prefill.coupon_codes` with **Razorpay's** name
  for it (below). Sent as its Shopify code, a coupon the shopper types at
  checkout (LITFAM15) replaces the bundle instead of adding to it (seen
  2026-12-25). By name the total can be a few paise over the cart's.
- Several codes (a single poster bundle, a split bundle, the free gift; at most
  three, see `BUNDLE_LIMIT`) → `prefill.coupon_codes` with **Razorpay's** coupon names. Razorpay
  names its copy of a Shopify discount after the discount's *title* in
  capitals, so `BUY4GET3FREE` is `BUY 4 GET 3 FREE (SINGLE POSTERS)`
  (`RAZORPAY_COUPON_NAMES` in `razorpay-actions.ts`; update it if a title
  changes in Shopify). Razorpay's own engine prices this, and its buy-X-get-Y
  can land a few paise off Shopify's (₹894.06 instead of ₹894 for 9 × ₹149 +
  gift). Split bundles + gift came out exact.
- For that to work, in Razorpay → Magic → Coupons: "Enable coupons" and "Let
  users combine coupons" are on (stack limit 3, auto-apply off, all coupons
  hidden from the list); every buy-X-get-Y coupon combines with product and
  shipping coupons, and the gift coupon with everything. All six bundle coupons
  also need "Buy X Get Y" combining on, or a single poster bundle and a split
  bundle will not both apply. Shopify-synced coupons
  throw a null error on save in Razorpay's editor: tick and untick a
  "Restricted Payment Methods" entry first (and for the gift, re-pick its two
  products under Discount Details).

Shipping, COD and the prepaid offer live in Razorpay's dashboard, not in code,
and must match `offers.ts`: Magic Shipping on, evaluated on the *discounted*
cart value, ₹80 below ₹349 and free from ₹349; a ₹49 COD fee (Advanced COD
workflows, overlapping fee rules take the highest charge); 5% off prepaid
(Offers, `offer_UF806yqxZsmvOF`; the two older offers are disabled, and
Razorpay offers cannot be deleted). Razorpay's own Meta/GA4 integrations must stay off, or Purchase is
counted twice.

**Deviation from the guide:** it redirects to Shopify's `order_status_url`;
we use our own `/checkout/complete` so the Purchase event fires on this domain.

Env: `NEXT_PUBLIC_RAZORPAY_KEY_ID` (public) and `RAZORPAY_KEY_SECRET` (server
only), set in Vercel for Production; `NEXT_PUBLIC_CHECKOUT_PROVIDER=fastrr`
only to switch Magic off. `NEXT_PUBLIC_*` values are baked in at build time,
so redeploy after changing them.

If the SDK's handler returns an order id without a payment id (how Magic
reports COD is not documented), `completeRazorpayCheckout` reads the order's
payments (`GET /v1/orders/:id/payments`) and completes with that one.

Known gaps: a payment made but never `complete`d (tab closed before the
handler ran) has no server-side safety net yet. Check Razorpay → Magic
Checkout → Orders against Shopify after the first real orders.

## Fastrr checkout

Shiprocket Checkout ("Fastrr") is an overlay that opens on top of the site in
place of Shopify's hosted checkout, adding COD, UPI and saved addresses. This
is their **custom website** integration, signed with an API key and secret.

Shopify remains the order system. Fastrr takes the payment; this app then
writes the order into Shopify.

```
"Checkout" tapped
  └─ server signs the cart ──► Fastrr access-token API ──► token
       └─ HeadlessCheckout.addToCart(token) opens the overlay
            └─ shopper pays
                 ├─► browser: /checkout/return ──► /checkout/complete
                 └─► Fastrr POSTs /api/fastrr/order-webhook
                          └─ order fetched over the signed API
                               └─ order created in Shopify (Admin API)
```

Anything that goes wrong before the overlay opens — script blocked, API down,
a cart Fastrr can't represent — falls back to Shopify's checkout, silently.
`window.__litwallsCheckout` in the console says which one a shopper got and
why; in development the cart drawer shows it too.

**Kill switch:** unset `NEXT_PUBLIC_FASTRR_SELLER_DOMAIN` and redeploy.

### What Shiprocket needs from you

Their team configures these against your account; none of it can be done from
this codebase. All four are on the production domain, so deploy first.

| What | URL |
| --- | --- |
| Fetch Products | `https://www.litwalls.in/api/fastrr/products` |
| Fetch Collections | `https://www.litwalls.in/api/fastrr/collections` |
| Fetch Products by Collection | `https://www.litwalls.in/api/fastrr/collection-products` |
| Order webhook | `https://www.litwalls.in/api/fastrr/order-webhook` |

They append `?page=1&limit=100` (and `collection_id=`) themselves.

Also set in the Fastrr dashboard, because Fastrr — not Shopify — now decides
them at checkout:

- **Shipping charges.** The site promises free over ₹349 and a flat ₹80 below
  (`lib/offers.ts`). Fastrr's shipping rule has to say the same.
- **COD charges and prepaid discounts**, if you want either. Whatever Fastrr
  charges is what the Shopify order records.
- **No coupons.** `LIT100` was retired; switch it off here too. Bundles and
  the gift are Shopify's; see below.

### Prices and discounts

Fastrr knows nothing about bundles or the free gift. It doesn't need
to (`lib/checkout/fastrr-cart.ts`):

- Normally the bundle and gift savings are **spread over the item prices**
  sent to Fastrr, and no fixed discount is sent. That matters: while a fixed
  `cart_discount` is present, Fastrr's own coupons can't be applied at all
  (tested 2026-12-03). Prices are spread in proportion, never to ₹0, and the
  total matches the cart. Whole rupees where possible; when none add up (four
  identical ₹399 sets paying for two, for instance) the unit price carries
  paise (₹199.50), and only if even that can't add up is a fixed
  `cart_discount` sent.
- Only when the cart holds an order discount (the newsletter code the site
  applies for a subscriber) is everything sent as one fixed `cart_discount`
  instead. Fastrr then can't apply its own coupons on top.

The discount names travel as a custom attribute (`litwalls_discounts`) so the
Shopify order can still say "BUNDLE+FREE-PRINTS". Fastrr can't be told to open
with a coupon already applied: its script passes a `discount_code` cookie and a
`fastrrCouponCode` param along, but the checkout applied neither when tried.

Because prices travel with each checkout, a stale catalogue sync on Fastrr's
side cannot change what anyone pays — it can only show an old name or image.

Custom prints go through Fastrr too. Their artwork link is a line property,
which Fastrr's cart cannot carry, so it never travels through Fastrr at all:
the order webhook reads the Shopify cart the checkout was signed from and puts
each line's properties back, variant by variant. If a custom print ever ends up
on an order without its artwork, the order is tagged `fastrr-missing-artwork`
(and `fastrr-review`) and says so in its note.

`NEXT_PUBLIC_FASTRR_ALLOW_CUSTOM=false` sends carts containing a custom print
to Shopify's checkout instead. Pull it if that tag ever appears.

### The Shopify order

`lib/checkout/fastrr-order.ts` builds it. Worth knowing when reading orders:

- Tagged `Fastrr`, `fastrr-<their id>`, and `COD` or `Prepaid`. The second tag
  is the duplicate guard — their webhooks repeat.
- COD orders are **payment pending**; prepaid ones are **paid**.
- The discount on the order is worked back from the amount Fastrr collected,
  so the Shopify total always equals what was charged, including any COD fee
  or prepaid discount Fastrr added.
- Tagged `fastrr-review` when something needs a person: Shopify rejected the
  customer's details (order created without them), the cart changed
  mid-checkout, or the amounts don't add up. Filter orders by that tag.
- Created through the Admin API, so Shopify's checkout pixel does not fire.
  The purchase is reported to Meta and GA4 from `/checkout/complete` instead;
  the two paths never double-count.

If Shiprocket's Shopify channel is also connected, it will import these orders
a second time. Exclude the `Fastrr` tag there, or disconnect one of the two.

### Optional: the two background jobs

**Reconcile.** Shiprocket recommends a periodic job behind the webhook. Set
`CRON_SECRET` and call, hourly:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" \
  "https://www.litwalls.in/api/fastrr/reconcile?hours=24"
```

It creates any successful Fastrr order that Shopify is missing and is safe to
run as often as you like.

**Live catalogue pushes.** The same webhook keeps the bundle lists current (see
"New products"); it also pushes changes to Fastrr as they happen: Shopify admin → Settings →
Notifications → Webhooks → add *Product creation*, *Product update*,
*Collection creation* and *Collection update*, format JSON, URL
`https://www.litwalls.in/api/fastrr/catalog-webhook`. Copy the signing secret from
that page into `SHOPIFY_WEBHOOK_SECRET`.

### Testing it

1. `NEXT_PUBLIC_FASTRR_ENV=staging` switches the script and the API to
   Shiprocket's sandbox — it needs staging credentials from them.
2. Add seven posters (so a bundle applies), tap Checkout, and confirm the
   overlay's total equals the drawer's.
3. Complete one COD order. Check that it appears in Shopify with the right
   lines, address and total, and that `/checkout/complete` showed it.
4. Repeat with a custom poster. The Shopify order line must carry its
   `Artwork` property, and the link must open the image you framed.

## Scripts

```bash
npm run dev     # dev server
npm run build   # production build
npm run lint    # eslint
npx tsc --noEmit  # typecheck

node scripts/sync-discounts.mjs                 # report offer setup in Shopify
node scripts/sync-discounts.mjs --apply         # bundle lists and discounts
node scripts/sync-discounts.mjs --apply --gift  # also the ₹0 gift (after deploy)
```


## Performance notes (2026-12-19)

Measured with Lighthouse (mobile, simulated slow 4G) before and after; the
changes are in the commit that adds this section.

- **Hero carousel** loads only the visible slide's pictures, then the next
  slide's once the page has loaded and gone idle (`warm` in
  `components/home/hero-carousel.tsx`). Every slide is in the page stacked in
  one grid cell, so lazy images in hidden slides used to download at once.
- **Catalogue artwork** in `public/collections/poster-art/` and
  `public/brand/hero-products/` has narrower copies in `w384/`, `w640/` and
  `w828/` subfolders; `lib/image-loader.ts` picks the smallest that fits.
  After adding a file to either folder run
  `node scripts/make-image-variants.mjs` (and `--check` to verify). A folder
  listed in the loader with missing copies serves broken images.
- **Analytics** load after the page: gtag.js uses `lazyOnload`; fbevents.js is
  injected on the window `load` event. The small bootstraps still run early and
  queue every call, so nothing is lost; only visitors who leave before the
  page has finished loading go uncounted.
- **Fastrr stylesheet** is added from `FastrrScript` after mount instead of as
  a `<link>` in the page: it `@import`s a Google font and blocked first paint.
- **Animated logo** is kept. Its preload (React adds one for any eager image)
  is `fetchPriority="low"` so it no longer competes with the hero.

## Google Merchant Center feed and headless theme (2026-12-19)

- **Feed:** `/feeds/google-merchant.xml` (RSS 2.0 + `g:` namespace, built in
  `src/lib/merchant-feed.ts`, revalidated hourly). One item per poster at the
  default (cheapest) size, so price, sale price and stock match the product
  page. Custom-upload products are left out. Add it in Merchant Center →
  Products → Feeds as a scheduled fetch of `https://www.litwalls.in/feeds/google-merchant.xml`.
  Shopify's Google & YouTube channel was rejected: it builds links from the
  primary domain `orders.litwalls.in`, not www.
- **Headless theme:** `shopify/headless-theme/` only redirects storefront URLs
  (`/products/x`, `/collections/x`, `/pages/x` → `/x`, everything else to the
  same path) to www.litwalls.in and marks them noindex. Upload it with
  `node scripts/upload-headless-theme.mjs`; it is created UNPUBLISHED and must
  be published by hand in Shopify admin. Checkout and order pages are not theme
  pages and are unaffected.

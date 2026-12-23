# PixelMart server

The Express API. It owns every business rule: whatever the website hides or
shows, access is checked here.

## Run it

1. `npm install`
2. `cp .env.example .env`, then fill in `MONGODB_URI`
3. `npm run dev`

Other commands: `npm test`, `npm run typecheck`, `npm run build`, `npm start`.

## How a user is verified

1. The user logs in on the website. Better Auth, which runs in the Next.js
   client, sets a session cookie there.
2. The website asks Better Auth for a token (`GET /api/auth/token`). It is a
   JWT signed with EdDSA, valid for 15 minutes.
3. The website sends it here as `Authorization: Bearer <token>`.
4. `verifyToken` checks the signature, issuer, audience and expiry using Better
   Auth's public keys (`/api/auth/jwks`). The two apps share no secret.
5. It then loads that user from MongoDB. The role and status in the database
   decide access, so a block or role change applies at once.

`verifyBuyer`, `verifySeller` and `verifyAdmin` run after `verifyToken`.

| Situation | Status |
|---|---|
| Missing, invalid or expired token | 401 |
| Wrong role, or blocked account | 403 |
| Someone else's order, product or review | 404 |
| Better Auth's public keys can't be loaded | 503 |

## Roles

Everyone who registers is a buyer. Nobody can choose their own role.

- **Seller:** a buyer applies, and an admin approves. Approval changes the role
  in the same update.
- **Admin:** another admin promotes them. The first one is made from the
  command line, after registering on the website:
  `npm run make-admin -- name@example.com`

| Route | Who | What it does |
|---|---|---|
| `GET /api/users/me` | Signed in | Own profile |
| `PATCH /api/users/me` | Signed in | Edit name, photo, phone and bio |
| `GET /api/users` | Admin | Users, with `search`, `role`, `status`, `page`, `limit` |
| `PATCH /api/users/:id/role` | Admin | Change role |
| `PATCH /api/users/:id/status` | Admin | Block (also signs them out) or unblock |
| `POST /api/seller-applications` | Buyer | Apply, or apply again after a rejection |
| `GET /api/seller-applications/me` | Signed in | Own application, or `null` |
| `GET /api/seller-applications` | Admin | Applications, with `status`, `page`, `limit` |
| `PATCH /api/seller-applications/:userId` | Admin | Approve, or reject with a reason |
| `GET /api/products` | Anyone | Approved products, with `search`, `category`, `seller`, `minPrice`, `maxPrice`, `rating`, `fileType`, `sort`, `page`, `limit` |
| `GET /api/products/featured`, `/trending` | Anyone | Six products each |
| `GET /api/products/:id` | Anyone | One approved product |
| `GET /api/products/:id/reviews` | Anyone | Its reviews and star counts |
| `GET /api/sellers/featured`, `/:id` | Anyone | Active sellers with their totals |
| `GET /api/reviews/latest` | Anyone | The four newest reviews |
| `GET /api/products/:id/buyer-state` | Buyer | Whether they saved, own or reviewed it |
| `GET /api/wishlist` | Buyer | Saved products, newest first |
| `PUT`, `DELETE /api/wishlist/:productId` | Buyer | Save or remove one |
| `GET /api/cart` | Buyer | Products in the cart, and what they cost |
| `POST /api/cart`, `DELETE /api/cart/:productId` | Buyer | Add or remove one |
| `POST /api/orders/preview` | Buyer | What checkout would cost, for one `productId` or the cart |
| `POST /api/orders/checkout` | Buyer | Saves a pending order and returns the payment page's address |
| `GET /api/orders/by-session/:sessionId` | Signed in | Own order, by its payment page |
| `POST /api/payments/webhook` | Stripe | Signed events that mark orders paid or failed |
| `GET /api/orders/me`, `/me/:id` | Signed in | Own purchases |
| `GET /api/orders`, `/:id` | Admin | Every order (`search` by order ID or buyer email, `status`), and one with its split |
| `GET /api/payments`, `/:id` | Admin | Confirmed payments (`search` by transaction ID), and what was checked for one |
| `GET /api/sales/me` | Seller | Every product sold in a paid order, with the 10% commission |
| `GET /api/earnings/me`, `/me/history` | Seller | Totals with the last 12 months, and every month with sales |
| `GET /api/payouts/me`, `/me/balance` | Seller | Payouts received, and what is ready, on hold and paid out |
| `GET /api/payouts/balances` | Admin | What each seller is owed (`status=ready` for those who can be paid) |
| `GET`, `POST /api/payouts` | Admin | Recorded payouts, and recording one that was sent by hand |
| `POST /api/ai/recommend` | Anyone | Up to 6 products for a `need`, picked by Gemini. 10 a minute |
| `GET /api/reviews/seller`, `/seller/products` | Seller | Reviews of own products (`productId`, `rating`), and which products have any |
| `GET /api/reviews` | Admin | Every review (`status`, `rating`) |
| `DELETE /api/reviews/:id/moderate` | Admin | Hides a review, with a `reason` its writer sees |
| `POST /api/orders/me/:id/items/:productId/download` | Signed in | A download link that works for 60 seconds |
| `GET /api/reviews/eligible`, `/me` | Buyer | Products to review, and own reviews |
| `POST /api/reviews` | Buyer | Review a product they bought, once |
| `PATCH`, `DELETE /api/reviews/:id` | Buyer | Change or delete their own |
| `POST /api/products` | Seller | Add a product, which then waits for approval |
| `GET /api/products/mine`, `/mine/:id` | Seller | Their own products in every status |
| `PATCH /api/products/:id` | Seller | Edit a product. Most changes need a new review |
| `DELETE /api/products/:id` | Admin, seller | Delete an unsold product. A seller's sold product is archived |
| `POST /api/uploads/image` | Seller | JPG, PNG or WebP up to 4 MB, kept in the public bucket |
| `POST /api/uploads/product-file` | Seller | An address the browser sends the product file to |
| `GET /api/products/admin` | Admin | Products in every status, with `status`, `search`, `page`, `limit` |
| `PATCH /api/products/:id/status` | Admin | Approve, archive, or reject with a reason |
| `GET /api/stats/public` | Anyone | Totals for the About page: approved products, active sellers and buyers |
| `GET /api/stats/admin` | Admin | Counts and charts for the admin overview |
| `GET /api/stats/seller` | Seller | Totals, monthly charts and best sellers for the seller overview |
| `GET /api/stats/buyer` | Buyer | Totals, recent purchases and recent downloads for the buyer overview |

The only active admin can't be demoted or blocked.

## Payouts

An admin sends the money outside PixelMart, then records it with the transfer's
reference. The server never moves money. Earnings can be paid out 14 days after
the sale, when buyers can no longer ask for a refund.

## AI finder

Text search and best sellers give up to 30 products on sale. Gemini picks from
that list, so it can't invent any. If the first model
fails or takes over 8 seconds, `GEMINI_BACKUP_MODEL` is asked. Without a key, or
without an answer, the finder returns the text search's matches.

## Payments

Stripe Checkout, in test mode. The website sends product IDs and the total the
buyer saw. The server reloads the prices, saves a pending order and opens a
payment page. Only Stripe's own answer, normally a signed webhook, marks an order
paid, after the amount and currency match. The buyer returning to the website
proves nothing.

If the webhook never arrives, the server asks Stripe itself: when the buyer opens
their order or purchases, when it starts, and every 10 minutes.

To try it on your computer:

1. Put `STRIPE_SECRET_KEY` (starts with `sk_test_`) in `.env`.
2. Run `stripe listen --forward-to localhost:4000/api/payments/webhook`, put the
   `whsec_...` it prints in `STRIPE_WEBHOOK_SECRET`, and leave it running.
3. Pay with card 4242 4242 4242 4242, any future date and any CVC.

Without the keys, the server runs and checkout says it isn't available yet.
The same goes for downloads, which need the `SUPABASE_` and `STORAGE_` keys.

## Data

Categories come from `npm run seed-categories`, which is safe to run again.

To try the shop before there are real products, run `npm run seed-demo`. It adds
16 demo products from 6 demo sellers, clearly named "Sample". Take them out with
`npm run seed-demo -- --remove`. Never run it on the live site.

The role and admin tests need a real database. They create temporary ones and drop them:
`TEST_MONGODB_URI="..." npm test`. Without it, they are skipped.

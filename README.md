# PixelMart API

The backend for PixelMart, a multi-vendor marketplace for digital products. It handles
the catalogue, checkout, private downloads, reviews, seller tools and administration.

Built with Express, TypeScript and MongoDB. The web app lives in
[PixelMart-Client](https://github.com/myshphew/PixelMart-Client).

**Live API:** https://pixelmart-backend-myshphew.vercel.app<br>
**Live site:** https://pixelmart-myshphew.vercel.app

**[API reference](docs/api.md)** · [Architecture](#architecture) · [Getting started](#getting-started) · [Testing](#testing) · [Deployment](#deployment)

## What it does

- **Catalogue:** search, filters, sorting and pages, all resolved in the database
- **Checkout:** Stripe payments that only Stripe can confirm
- **Downloads:** private files, served through links that expire after 60 seconds
- **Roles:** buyers, sellers and admins, with ownership checked on every request
- **Moderation:** approval for sellers and products, and removal of reviews, with reasons
- **Reporting:** sales, earnings and platform statistics from aggregation pipelines
- **Recommendations:** Gemini picks products that fit a description

## Tech stack

| Area | Packages |
|---|---|
| Server | Express 5, TypeScript, Helmet, CORS, express-rate-limit |
| Data | MongoDB with the native driver |
| Validation | Zod, for requests and settings |
| Login checks | jose, against Better Auth's public keys |
| Payments | Stripe Checkout |
| Files | Supabase Storage, Multer |
| AI | Google Gen AI SDK |
| Tests | Vitest, Supertest |

## Architecture

```mermaid
flowchart LR
  Web[Next.js app] -->|JWT| API[Express API]
  API -->|public keys| Web
  API --> DB[(MongoDB)]
  API -->|signed links| Storage[(Supabase Storage)]
  API --> Gemini
  API -->|checkout pages| Stripe
  Stripe -->|signed webhooks| API
```

Code is grouped by feature. Inside a module, routes declare who may call what,
controllers validate input, and services hold the rules and queries.

```text
src/
├── app.ts            Middleware and routes
├── server.ts         Connects, creates indexes and starts listening
├── config/           Settings, database, indexes and outside services
├── middlewares/      Login, roles, request limits and errors
├── modules/          One folder per feature
├── scripts/          First admin and categories
└── utils/            Validation, paging and shared helpers
```

### Authentication

Better Auth runs in the web app and issues a JWT that lasts 15 minutes. For each
request, `verifyToken`:

1. checks the token's signature, issuer, audience and expiry with Better Auth's public
   keys, so the two services share no signing secret
2. loads that user from the database, which decides their role and status

A block or role change therefore applies at once, even while an older token is still
valid. `verifyBuyer`, `verifySeller` and `verifyAdmin` then limit routes by role. IDs and
roles sent by the client are never trusted.

### Payments

```mermaid
sequenceDiagram
  participant Buyer
  participant API
  participant Stripe
  Buyer->>API: Product IDs and the total they saw
  API->>API: Reload prices, save a pending order
  API->>Stripe: Create a payment page
  API-->>Buyer: Its address
  Buyer->>Stripe: Pays
  Stripe->>API: Signed webhook
  API->>API: Check amount and currency, mark as paid
```

- **Prices come from the database.** If the total has changed, the buyer is asked to look
  again before paying.
- **Returning to the site proves nothing.** An order is only paid once Stripe says so.
- **A lost webhook isn't a lost order.** The API asks Stripe itself at startup, every 10
  minutes, and when a buyer opens their purchases.
- **Repeated events are harmless.** The order, payment, sales count and cart change in one
  transaction, and transaction IDs are unique.

### Data

| Collection | Holds |
|---|---|
| `users` | Accounts, roles, seller application and profile, cart and wishlist |
| `categories` | What products are grouped by |
| `products` | Listings, approval status and the private file's key |
| `orders` | Items with their price and commission at the time of purchase |
| `payments` | Every paid or failed payment |
| `reviews` | One per buyer and product |

Better Auth adds its own collections for sessions and login methods.

Money is stored as integer cents. Orders copy product details, so later edits never
change someone's history. Indexes are defined in
[`indexes.ts`](src/config/indexes.ts) and created at startup.

### Design decisions

- **Files skip the API.** Browsers upload to private storage with a signed address. The
  API then reads the real size from storage instead of trusting the form.
- **A new file waits for approval.** Buyers keep getting the approved version until an
  admin accepts the replacement.
- **Images are checked by content.** The first bytes decide the type, because names and
  headers can be faked.
- **The AI can't invent products.** Gemini chooses numbers from a list of real ones, and
  anything outside it is dropped. If two models fail, keyword matches are returned.
- **There is always an admin.** The last active one can't be blocked or demoted, even by
  two requests at the same moment.
- **Errors are safe to show.** Expected ones have clear messages. Unexpected ones are
  logged and answered with a general message.

## Getting started

You need Node.js 22 or later and a MongoDB replica set, as transactions don't work on a
standalone server. MongoDB Atlas is one by default.

```bash
npm install
cp .env.example .env         # then fill in the values
npm run seed-categories      # products need these
npm run dev                  # http://localhost:4000
```

The web app must be running too, because login checks use its public keys.

To create the first admin, register on the website, then run:

```bash
npm run make-admin -- name@example.com
```

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | Yes | The same database the web app uses |
| `CLIENT_URL` | In production | The web app's address, identical to its `BETTER_AUTH_URL` |
| `PORT` | No | 4000 by default |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | For payments | Stripe's API key and webhook secret |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | For files | Supabase project and server key |
| `STORAGE_BUCKET` | For files | Private bucket for product files, up to 50 MB each |
| `IMAGE_BUCKET` | No | Public bucket for images, `product-images` by default |
| `GEMINI_API_KEY` | For AI | Without it, the finder matches keywords |
| `GEMINI_MODEL`, `GEMINI_BACKUP_MODEL` | No | Models to ask, in that order |

Features without their keys answer that they aren't available yet, and everything else
keeps working.

### Test payments

Forward Stripe's events to your computer, and put the `whsec_...` value it prints in
`STRIPE_WEBHOOK_SECRET`:

```bash
stripe listen --forward-to localhost:4000/api/payments/webhook
```

Then pay with card `4242 4242 4242 4242`, any future date and any CVC.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the server and restarts it on changes |
| `npm run build`, `npm start` | Compiles to `dist/`, then runs it |
| `npm run typecheck` | Checks types |
| `npm test` | Runs the tests |
| `npm run seed-categories` | Adds missing categories. Safe to repeat |
| `npm run make-admin -- <email>` | Makes an existing account an admin |

A new database has no products. Sellers add them on the website, and an admin approves
them.

## Testing

Tests call the API over HTTP and use a real database, so permissions, queries and
transactions are covered together. Stripe, Gemini and storage are replaced with stand-ins.

```bash
TEST_MONGODB_URI="mongodb+srv://..." npm test
```

Each file creates its own temporary database and drops it afterwards. Without
`TEST_MONGODB_URI`, tests that need a database are skipped.

## Deployment

```bash
npm ci
npm run build
npm start
```

- **On Vercel**, import the repository and add the environment variables. `vercel.json`
  runs it in Mumbai, so change that if your database is elsewhere. Vercel serves
  `src/app.ts` and never runs `src/server.ts`, so:
  - Run the server once elsewhere with the same database, which creates the indexes.
  - The ten-minute payment check doesn't run. Stripe's webhook reports payments, and an
    order is also checked when its buyer opens it.
  - Request limits are counted per instance.
- **Match the addresses.** `CLIENT_URL` must equal the web app's `BETTER_AUTH_URL`. It is
  used to verify tokens and is the only site browsers may call the API from.
- **Add a Stripe webhook** for `<API address>/api/payments/webhook` with the events
  `checkout.session.completed` and `checkout.session.expired`.

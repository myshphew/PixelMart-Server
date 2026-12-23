# API reference

All paths start with `/api`. Requests and answers are JSON, except for image uploads and
Stripe's webhook.

## Conventions

**Login.** Send `Authorization: Bearer <token>`, using a token from the web app's
`GET /api/auth/token`. The Access column shows who may call a route. "Signed in" means
any role.

**Lists.** Paged routes accept `page` and `limit` (up to 50), and answer with:

```json
{ "items": [], "total": 0, "page": 1, "totalPages": 0, "limit": 10 }
```

**Money** is in integer cents. The exceptions are `minPrice` and `maxPrice`, which are in
dollars.

**Errors** always have a `message` that is safe to show. Some add a `code` for the client
to react to, or one message per field:

```json
{ "message": "Check the details and try again", "fields": { "name": "Enter your name." } }
```

| Status | Meaning |
|---|---|
| 400 | Invalid input |
| 401 | Missing, invalid or expired token |
| 403 | Wrong role, or a blocked account (`ACCOUNT_BLOCKED`) |
| 404 | Not found, or it belongs to someone else |
| 409 | Not possible right now, such as a changed price (`PRICE_CHANGED`) or a product no longer on sale (`UNAVAILABLE`) |
| 413 | The image is too large |
| 429 | Too many requests |
| 502, 503 | An outside service failed or isn't set up |

**Limits per minute:** 10 checkouts and 30 uploads for each user, and 10 AI
recommendations for each IP address.

## Users

| Route | Access | Purpose |
|---|---|---|
| `GET /users/me` | Signed in | Own profile |
| `PATCH /users/me` | Signed in | Edit name, photo, phone and bio. Sellers can also change their store name |
| `GET /users` | Admin | List users. Filters: `search`, `role`, `status` |
| `GET /users/:id` | Admin | One user, with their purchase, review and product counts |
| `PATCH /users/:id/role` | Admin | Change a role |
| `PATCH /users/:id/status` | Admin | Block, which also signs them out, or unblock |

## Seller applications

| Route | Access | Purpose |
|---|---|---|
| `POST /seller-applications` | Buyer | Apply, or apply again after a rejection |
| `GET /seller-applications/me` | Signed in | Own application, or `null` |
| `GET /seller-applications` | Admin | List applications. Filter: `status` |
| `PATCH /seller-applications/:userId` | Admin | Approve, which makes them a seller, or reject with a `reason` |

## Products

| Route | Access | Purpose |
|---|---|---|
| `GET /products` | Anyone | Products on sale. Filters: `search`, `category`, `seller`, `minPrice`, `maxPrice`, `rating`, `fileType`. Sort: `newest`, `best-selling`, `price-asc`, `price-desc` |
| `GET /products/featured` | Anyone | Six products, best rated first |
| `GET /products/trending` | Anyone | Six products, best selling first |
| `GET /products/:id` | Anyone | One product on sale |
| `GET /products/:id/reviews` | Anyone | Its reviews and star counts |
| `GET /products/:id/buyer-state` | Buyer | Whether they saved, own or reviewed it |
| `GET /products/mine` | Seller | Own products in every status. Filters: `search`, `status` |
| `GET /products/mine/:id` | Seller | One of their own products |
| `POST /products` | Seller | Add a product, which then waits for approval |
| `PATCH /products/:id` | Seller | Edit a product. Most changes need a new approval |
| `DELETE /products/:id` | Admin, seller | Delete an unsold product. A seller's sold product is archived instead |
| `GET /products/admin` | Admin | Every product. Filters: `search`, `status` |
| `PATCH /products/:id/status` | Admin | Approve, archive, or reject with a `reason` |

## Categories

| Route | Access | Purpose |
|---|---|---|
| `GET /categories` | Anyone | The categories in use |

## Uploads

| Route | Access | Purpose |
|---|---|---|
| `POST /uploads/image` | Seller | Send a JPG, PNG or WebP up to 4 MB as form data named `image` |
| `POST /uploads/product-file` | Seller | Get a signed address to upload a product file of up to 50 MB |

## Sellers

| Route | Access | Purpose |
|---|---|---|
| `GET /sellers/featured` | Anyone | Active sellers with the most products |
| `GET /sellers/:id` | Anyone | A seller's public profile and totals |

## Wishlist and cart

| Route | Access | Purpose |
|---|---|---|
| `GET /wishlist` | Buyer | Saved products, newest first |
| `PUT /wishlist/:productId` | Buyer | Save a product |
| `DELETE /wishlist/:productId` | Buyer | Remove it |
| `GET /cart` | Buyer | Products in the cart, and what they cost |
| `POST /cart` | Buyer | Add a product by `productId` |
| `DELETE /cart/:productId` | Buyer | Remove it |

## Orders

| Route | Access | Purpose |
|---|---|---|
| `POST /orders/preview` | Buyer | What checkout would cost, for one `productId` or the whole cart |
| `POST /orders/checkout` | Buyer | Save a pending order and get the payment page's address |
| `GET /orders/by-session/:sessionId` | Signed in | Own order, found by its Stripe session |
| `GET /orders/me` | Signed in | Own purchases |
| `GET /orders/me/:id` | Signed in | One of their purchases |
| `POST /orders/me/:id/items/:productId/download` | Signed in | A download link that works for 60 seconds |
| `GET /orders` | Admin | Every order. Filters: `search` by order ID or buyer email, `status` |
| `GET /orders/:id` | Admin | One order, with commission and each seller's share |

## Payments

| Route | Access | Purpose |
|---|---|---|
| `POST /payments/webhook` | Stripe | Signed events that mark orders paid or failed |
| `GET /payments` | Admin | Paid and failed payments. Filters: `search` by transaction ID, `status` |
| `GET /payments/:id` | Admin | One payment, and what was checked |

## Reviews

| Route | Access | Purpose |
|---|---|---|
| `GET /reviews/latest` | Anyone | The four newest reviews |
| `GET /reviews/eligible` | Buyer | Purchases they haven't reviewed yet |
| `GET /reviews/me` | Buyer | Own reviews |
| `POST /reviews` | Buyer | Review a product they bought, once |
| `PATCH /reviews/:id` | Buyer | Edit their own review |
| `DELETE /reviews/:id` | Buyer | Delete their own review |
| `GET /reviews/seller` | Seller | Reviews of their products. Filters: `productId`, `rating` |
| `GET /reviews/seller/products` | Seller | Which of their products have reviews |
| `GET /reviews` | Admin | Every review. Filters: `status`, `rating` |
| `DELETE /reviews/:id/moderate` | Admin | Hide a review, with a `reason` its writer sees |

## Sales and earnings

| Route | Access | Purpose |
|---|---|---|
| `GET /sales/me` | Seller | Every product sold in a paid order, with the 10% commission |
| `GET /earnings/me` | Seller | Totals and the last 12 months |
| `GET /earnings/me/history` | Seller | Every month with sales |

## Statistics

| Route | Access | Purpose |
|---|---|---|
| `GET /stats/public` | Anyone | Counts of products, sellers and buyers |
| `GET /stats/buyer` | Buyer | Totals, recent purchases and recent downloads |
| `GET /stats/seller` | Seller | Totals, monthly charts and best sellers |
| `GET /stats/admin` | Admin | Platform totals, revenue, registrations and categories |

## AI finder

| Route | Access | Purpose |
|---|---|---|
| `POST /ai/recommend` | Anyone | Up to six products for a `need` of up to 300 characters |

The answer's `isAi` is `false` when Gemini couldn't help and keyword matches were used.

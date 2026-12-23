import { orders, payments, payouts, products, reviews } from "./db.js";

/** Runs at startup. Creating an index that already exists does nothing. */
export async function createIndexes() {
  await Promise.all([
    orders.createIndex({ buyerId: 1, createdAt: -1 }),
    orders.createIndex({ createdAt: -1 }),
    orders.createIndex({ sessionId: 1 }),
    orders.createIndex({ "items.sellerId": 1, paidAt: -1 }),
    products.createIndex({ sellerId: 1, createdAt: -1 }),
    // The shop's sort orders and filters.
    products.createIndex({ status: 1, createdAt: -1 }),
    products.createIndex({ status: 1, totalSales: -1, createdAt: -1 }),
    products.createIndex({ status: 1, finalPrice: 1 }),
    products.createIndex({ status: 1, categoryId: 1, finalPrice: 1 }),
    // Shop search and the AI finder. A higher weight ranks higher.
    products.createIndex(
      {
        name: "text",
        tags: "text",
        software: "text",
        sellerName: "text",
        shortDescription: "text",
        description: "text",
      },
      {
        name: "search",
        weights: { name: 10, tags: 5, software: 5, sellerName: 3, shortDescription: 2 },
      },
    ),
    payouts.createIndex({ sellerId: 1, reference: 1 }, { unique: true }),
    payouts.createIndex({ paidAt: -1 }),
    // Stops a repeated webhook from saving a payment twice.
    payments.createIndex({ transactionId: 1 }, { unique: true }),
    // One review per product and buyer.
    reviews.createIndex({ productId: 1, buyerId: 1 }, { unique: true }),
  ]);
}

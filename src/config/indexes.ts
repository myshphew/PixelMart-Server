import { orders, payments, products, reviews } from "./db.js";

/** Runs at startup. Creating an index that already exists does nothing. */
export async function createIndexes() {
  await Promise.all([
    orders.createIndex({ buyerId: 1, createdAt: -1 }),
    orders.createIndex({ createdAt: -1 }),
    orders.createIndex({ sessionId: 1 }),
    orders.createIndex({ "items.sellerId": 1, paidAt: -1 }),
    products.createIndex({ sellerId: 1, createdAt: -1 }),
    // Stops a repeated webhook from saving a payment twice.
    payments.createIndex({ transactionId: 1 }, { unique: true }),
    // One review per product and buyer.
    reviews.createIndex({ productId: 1, buyerId: 1 }, { unique: true }),
  ]);
}

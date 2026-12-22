import { orders } from "./db.js";

/** Runs at startup. Creating an index that already exists does nothing. */
export async function createIndexes() {
  await Promise.all([orders.createIndex({ buyerId: 1, createdAt: -1 })]);
}

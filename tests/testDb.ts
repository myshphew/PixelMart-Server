import { randomBytes } from "node:crypto";
import { MongoClient } from "mongodb";
import type { CategoryDocument } from "../src/modules/categories/categories.js";
import type { OrderDocument } from "../src/modules/orders/order.types.js";
import type { PaymentDocument } from "../src/modules/payments/payment.types.js";
import type { PayoutDocument } from "../src/modules/payouts/payout.types.js";
import type { ProductDocument } from "../src/modules/products/product.types.js";
import type { ReviewDocument } from "../src/modules/reviews/review.types.js";
import type { UserDocument } from "../src/modules/users/user.types.js";
import type { ObjectId } from "mongodb";

/**
 * Stands in for src/config/db.ts with a new, randomly named database per test
 * file, which is dropped afterwards. Run: TEST_MONGODB_URI=... npm test
 */
export const testUri = process.env.TEST_MONGODB_URI;
export const mongoClient = new MongoClient(testUri ?? "mongodb://unused.test");
const db = mongoClient.db(`pixelmart_test_${randomBytes(4).toString("hex")}`);

export const users = db.collection<UserDocument>("users");
export const sessions = db.collection<{ userId: ObjectId }>("session");
export const categories = db.collection<CategoryDocument>("categories");
export const products = db.collection<ProductDocument>("products");
export const orders = db.collection<OrderDocument>("orders");
export const payments = db.collection<PaymentDocument>("payments");
export const payouts = db.collection<PayoutDocument>("payouts");
export const reviews = db.collection<ReviewDocument>("reviews");

export async function dropTestDb() {
  await db.dropDatabase();
  await mongoClient.close();
}

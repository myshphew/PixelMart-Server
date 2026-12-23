import { MongoClient, type ObjectId } from "mongodb";
import type { CategoryDocument } from "../modules/categories/categories.js";
import type { OrderDocument } from "../modules/orders/order.types.js";
import type { PaymentDocument } from "../modules/payments/payment.types.js";
import type { PayoutDocument } from "../modules/payouts/payout.types.js";
import type { ProductDocument } from "../modules/products/product.types.js";
import type { ReviewDocument } from "../modules/reviews/review.types.js";
import type { UserDocument } from "../modules/users/user.types.js";
import { env } from "./env.js";

export const mongoClient = new MongoClient(env.MONGODB_URI, {
  serverSelectionTimeoutMS: 8_000,
});

// Must match the name in the client's lib/db.ts.
const db = mongoClient.db("pixelmart");

/** Created by Better Auth in the client. */
export const users = db.collection<UserDocument>("users");

/** Better Auth's login sessions. Deleting one signs that device out. */
export const sessions = db.collection<{ userId: ObjectId }>("session");

export const categories = db.collection<CategoryDocument>("categories");
export const products = db.collection<ProductDocument>("products");
export const orders = db.collection<OrderDocument>("orders");
export const payments = db.collection<PaymentDocument>("payments");
export const payouts = db.collection<PayoutDocument>("payouts");
export const reviews = db.collection<ReviewDocument>("reviews");

import type { ClientSession, ObjectId } from "mongodb";
import { products } from "../../config/db.js";

/** What the shop shows and sells. Use it in every public product query. */
export const onSale = {
  status: "approved",
  isSellerInactive: { $ne: true },
} as const;

/**
 * Takes a seller's products out of the shop, or puts them back. Their own
 * status stays the same, and buyers can still download what they bought.
 */
export async function setSellerActive(
  sellerId: ObjectId,
  isActive: boolean,
  session?: ClientSession,
) {
  await products.updateMany(
    { sellerId },
    isActive
      ? { $unset: { isSellerInactive: "" } }
      : { $set: { isSellerInactive: true } },
    { session },
  );
}

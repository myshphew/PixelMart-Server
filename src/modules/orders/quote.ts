import type { ObjectId } from "mongodb";
import { orders } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import type { ProductDocument } from "../products/product.types.js";

const COMMISSION_RATE = 0.1;

/** PixelMart's share of a price, and the seller's. */
export function splitPrice(price: number) {
  const commission = Math.round(price * COMMISSION_RATE);
  return { commission, sellerNet: price - commission };
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);

/** What a set of products costs, from the prices in the database. */
export function getTotals(products: ProductDocument[]) {
  const subtotal = sum(products.map(({ regularPrice }) => regularPrice));
  const total = sum(products.map(({ finalPrice }) => finalPrice));
  return { subtotal, discount: subtotal - total, total };
}

/** Refuses products the buyer already owns, and ones they sell themselves. */
export async function assertCanBuy(
  buyerId: ObjectId,
  products: ProductDocument[],
) {
  const own = products.find(({ sellerId }) => sellerId.equals(buyerId));
  if (own) throw new ApiError(409, `You can’t buy your own product: ${own.name}`);

  const ids = products.map(({ _id }) => _id);
  const purchase = await orders.findOne({
    buyerId,
    paymentStatus: "paid",
    "items.productId": { $in: ids },
  });
  const owned = purchase?.items.find(({ productId }) =>
    ids.some((id) => id.equals(productId)),
  );
  if (owned) throw new ApiError(409, `You already own ${owned.name}`);
}

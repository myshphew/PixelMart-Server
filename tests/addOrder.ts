import { ObjectId } from "mongodb";
import type { OrderDocument } from "../src/modules/orders/order.types.js";
import type { ProductDocument } from "../src/modules/products/product.types.js";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { orders } from "./testDb.js";

/** An order for these products, paid unless changed. */
export async function addOrder(
  buyer: UserDocument,
  bought: ProductDocument[],
  changes: Partial<OrderDocument> = {},
) {
  const total = bought.reduce((sum, { finalPrice }) => sum + finalPrice, 0);
  const order: OrderDocument = {
    _id: new ObjectId(),
    buyerId: buyer._id,
    items: bought.map((product) => ({
      productId: product._id,
      name: product.name,
      thumbnail: product.thumbnail,
      fileType: product.fileType,
      fileSize: product.fileSize,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      regularPrice: product.regularPrice,
      price: product.finalPrice,
      commission: Math.round(product.finalPrice * 0.1),
      sellerNet: product.finalPrice - Math.round(product.finalPrice * 0.1),
      downloads: [],
    })),
    subtotal: total,
    discount: 0,
    total,
    currency: "usd",
    paymentStatus: "paid",
    orderStatus: "completed",
    gateway: "stripe",
    sessionId: null,
    transactionId: "pi_test",
    paidAt: new Date(),
    createdAt: new Date(),
    ...changes,
  };
  await orders.insertOne(order);
  return order;
}

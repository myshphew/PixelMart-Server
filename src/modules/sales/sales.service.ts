/** What a seller sold. Only paid orders count. */
import type { ObjectId } from "mongodb";
import { orders } from "../../config/db.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import type { OrderItem } from "../orders/order.types.js";
import type { ListOrdersQuery } from "../orders/order.validation.js";

type Sale = { _id: ObjectId; paidAt: Date; item: OrderItem };

/** One result per product sold. An order can hold other sellers' items too. */
export const salesOf = (sellerId: ObjectId) => [
  { $match: { paymentStatus: "paid", "items.sellerId": sellerId } },
  { $project: { paidAt: 1, item: "$items" } },
  { $unwind: "$item" },
  { $match: { "item.sellerId": sellerId } },
];

export async function listSales(sellerId: ObjectId, query: ListOrdersQuery) {
  const [found, counted] = await Promise.all([
    orders
      .aggregate<Sale>([
        ...salesOf(sellerId),
        { $sort: { paidAt: -1, _id: -1, "item.productId": 1 } },
        { $skip: skipFor(query) },
        { $limit: query.limit },
      ])
      .toArray(),
    orders
      .aggregate<{ total: number }>([
        ...salesOf(sellerId),
        { $count: "total" },
      ])
      .toArray(),
  ]);
  return toPage(found.map(toRow), counted[0]?.total ?? 0, query);
}

/** Listed one by one: who bought it isn't the seller's business. */
function toRow({ _id, paidAt, item }: Sale) {
  return {
    orderId: _id.toHexString(),
    productId: item.productId.toHexString(),
    productName: item.name,
    paidAt,
    // Digital products are bought one at a time.
    quantity: 1,
    gross: item.price,
    commission: item.commission,
    net: item.sellerNet,
  };
}

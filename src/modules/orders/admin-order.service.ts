/** Every order, for admins. Read-only: only the gateway marks orders paid. */
import type { Filter, ObjectId } from "mongodb";
import { orders } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { syncOrders } from "../payments/payment.service.js";
import { findBuyers, findIdsByEmail } from "../users/buyers.js";
import type { OrderDocument } from "./order.types.js";
import type { ListAdminOrdersQuery } from "./order.validation.js";

export async function listAdminOrders(query: ListAdminOrdersQuery) {
  const filter: Filter<OrderDocument> = {};
  if (query.status) filter.paymentStatus = query.status;
  if (query.search) {
    filter.$or = [
      { buyerId: { $in: await findIdsByEmail(query.search) } },
      ...matchId(query.search),
    ];
  }

  const [found, total] = await Promise.all([
    orders
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit)
      .toArray(),
    orders.countDocuments(filter),
  ]);
  const buyerOf = await findBuyers(found.map(({ buyerId }) => buyerId));
  return toPage(
    found.map((order) => ({
      id: order._id.toHexString(),
      buyer: buyerOf(order.buyerId),
      productNames: order.items.map(({ name }) => name),
      total: order.total,
      paymentStatus: order.paymentStatus,
      createdAt: order.createdAt,
    })),
    total,
    query,
  );
}

/** Whole IDs, or the end of one as the website shows it: "#1A2B3C4D". */
function matchId(search: string): Filter<OrderDocument>[] {
  const end = search.replace(/^#/, "").toLowerCase();
  if (!/^[0-9a-f]{4,24}$/.test(end)) return [];
  return [
    {
      $expr: {
        $regexMatch: { input: { $toString: "$_id" }, regex: `${end}$` },
      },
    },
  ];
}

export async function getAdminOrder(id: ObjectId) {
  await syncOrders({ _id: id });
  const order = await orders.findOne({ _id: id });
  if (!order) throw new ApiError(404, "Order not found");

  const buyerOf = await findBuyers([order.buyerId]);
  return {
    id: order._id.toHexString(),
    buyer: buyerOf(order.buyerId),
    items: order.items.map((item) => ({
      productId: item.productId.toHexString(),
      name: item.name,
      thumbnail: item.thumbnail,
      sellerName: item.sellerName,
      regularPrice: item.regularPrice,
      price: item.price,
      commission: item.commission,
      sellerNet: item.sellerNet,
      downloadCount: item.downloads.length,
    })),
    subtotal: order.subtotal,
    discount: order.discount,
    total: order.total,
    paymentStatus: order.paymentStatus,
    transactionId: order.transactionId,
    paidAt: order.paidAt,
    createdAt: order.createdAt,
  };
}

/** What people bought. The buyer's ID is part of every query. */
import type { ObjectId } from "mongodb";
import { orders, products } from "../../config/db.js";
import { createDownloadUrl } from "../../config/storage.js";
import { ApiError } from "../../utils/ApiError.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { syncOrders } from "../payments/payment.service.js";
import { findOwnReviews } from "../reviews/my-review.service.js";
import type { OrderDocument } from "./order.types.js";
import type { ListOrdersQuery } from "./order.validation.js";

export async function listOrders(buyerId: ObjectId, query: ListOrdersQuery) {
  await syncOrders({ buyerId });
  const filter = { buyerId };
  const [found, total] = await Promise.all([
    orders
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit)
      .toArray(),
    orders.countDocuments(filter),
  ]);
  return toPage(
    found.map((order) => ({
      id: order._id.toHexString(),
      productNames: order.items.map(({ name }) => name),
      thumbnail: order.items[0]?.thumbnail,
      total: order.total,
      paymentStatus: order.paymentStatus,
      orderStatus: order.orderStatus,
      createdAt: order.createdAt,
    })),
    total,
    query,
  );
}

export async function getOrder(buyerId: ObjectId, id: ObjectId) {
  await syncOrders({ _id: id, buyerId });
  const order = await orders.findOne({ _id: id, buyerId });
  if (!order) throw new ApiError(404, "Purchase not found");
  return toDetails(order);
}

/** Listed one by one: commission and the seller's share aren't the buyer's business. */
export async function toDetails(order: OrderDocument) {
  const ownReviews = await findOwnReviews(
    order.buyerId,
    order.items.map(({ productId }) => productId),
  );
  return {
    id: order._id.toHexString(),
    items: order.items.map((item) => ({
      productId: item.productId.toHexString(),
      name: item.name,
      thumbnail: item.thumbnail,
      fileType: item.fileType,
      fileSize: item.fileSize,
      sellerName: item.sellerName,
      regularPrice: item.regularPrice,
      price: item.price,
      review: ownReviews.get(item.productId.toHexString()) ?? null,
    })),
    subtotal: order.subtotal,
    discount: order.discount,
    total: order.total,
    paymentStatus: order.paymentStatus,
    orderStatus: order.orderStatus,
    gateway: order.gateway,
    transactionId: order.transactionId,
    paidAt: order.paidAt,
    createdAt: order.createdAt,
  };
}

const MAX_DOWNLOAD_HISTORY = 50;

/** A short-lived link to the file, for people who paid for it. */
export async function downloadItem(
  buyerId: ObjectId,
  orderId: ObjectId,
  productId: ObjectId,
) {
  const filter = {
    _id: orderId,
    buyerId,
    paymentStatus: "paid",
    "items.productId": productId,
  } as const;
  if (!(await orders.findOne(filter))) {
    throw new ApiError(404, "Purchase not found");
  }

  // Works in every status: products stay downloadable after leaving the shop.
  const product = await products.findOne({ _id: productId });
  if (!product) throw new ApiError(404, "This file is no longer available");

  const { fileKey, fileType } = product.releasedFile ?? product;
  const url = await createDownloadUrl(fileKey, `${product.name}.${fileType}`);
  await orders.updateOne(filter, {
    $push: {
      "items.$.downloads": { $each: [new Date()], $slice: -MAX_DOWNLOAD_HISTORY },
    },
  });
  return { url };
}

/** The paid order that contains this product, if the user bought it. */
export function findPurchase(buyerId: ObjectId, productId: ObjectId) {
  return orders.findOne({
    buyerId,
    paymentStatus: "paid",
    "items.productId": productId,
  });
}

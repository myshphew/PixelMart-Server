import { ObjectId, type Filter } from "mongodb";
import {
  mongoClient,
  orders,
  payments,
  products,
  users,
} from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import type { OrderDocument } from "../orders/order.types.js";
import { checkSession, type PaymentEvent } from "./gateway.js";

/** Takes only what the gateway itself says. Nothing else marks an order paid. */
export async function handlePaymentEvent(event: PaymentEvent) {
  const order = ObjectId.isValid(event.orderId)
    ? await orders.findOne({
        _id: new ObjectId(event.orderId),
        sessionId: event.sessionId,
      })
    : null;
  if (!order) {
    // Another app on the same Stripe account, or a deleted order.
    console.warn(`No order for Stripe session ${event.sessionId}`);
    return;
  }

  if (event.type === "expired") {
    await failOrder(order._id, event.eventId);
    return;
  }

  const { transactionId, amount, currency } = event;
  if (!transactionId || amount !== order.total || currency !== order.currency) {
    console.error(`Payment for order ${event.orderId} doesn't match its total`);
    throw new ApiError(400, "The payment doesn’t match the order");
  }

  const productIds = order.items.map(({ productId }) => productId);
  const paidAt = new Date();

  await mongoClient.withSession((session) =>
    session.withTransaction(async () => {
      const { matchedCount } = await orders.updateOne(
        { _id: order._id, paymentStatus: { $ne: "paid" } },
        {
          $set: {
            paymentStatus: "paid",
            orderStatus: "completed",
            transactionId,
            paidAt,
          },
        },
        { session },
      );
      // Stripe can send an event more than once.
      if (!matchedCount) return;

      await payments.insertOne(
        {
          _id: new ObjectId(),
          orderId: order._id,
          buyerId: order.buyerId,
          gateway: order.gateway,
          transactionId,
          amount,
          currency,
          status: "paid",
          validatedAt: paidAt,
          details: { eventId: event.eventId, sessionId: event.sessionId },
        },
        { session },
      );
      await products.updateMany(
        { _id: { $in: productIds } },
        { $inc: { totalSales: 1 } },
        { session },
      );
      await users.updateOne(
        { _id: order.buyerId },
        { $pullAll: { cart: productIds, wishlist: productIds } },
        { session },
      );
    }),
  );
}

/** For orders whose payment page closed. Paid orders never change back. */
export async function failOrder(orderId: ObjectId, eventId: string | null = null) {
  await mongoClient.withSession((session) =>
    session.withTransaction(async () => {
      const order = await orders.findOneAndUpdate(
        { _id: orderId, paymentStatus: "pending" },
        { $set: { paymentStatus: "failed", orderStatus: "cancelled" } },
        { session },
      );
      // Without a payment page, nobody could try to pay.
      if (!order?.sessionId) return;

      await payments.insertOne(
        {
          _id: new ObjectId(),
          orderId,
          buyerId: order.buyerId,
          gateway: order.gateway,
          transactionId: order.sessionId,
          amount: order.total,
          currency: order.currency,
          status: "failed",
          validatedAt: new Date(),
          details: { eventId, sessionId: order.sessionId },
        },
        { session },
      );
    }),
  );
}

const MAX_SYNCED = 100;

/**
 * Asks the gateway about unpaid orders, in case its message never arrived.
 * Never throws: the orders stay as they are and are checked again next time.
 */
export async function syncOrders(filter: Filter<OrderDocument> = {}) {
  try {
    const pending = await orders
      .find({ ...filter, paymentStatus: "pending" })
      .sort({ createdAt: -1 })
      .limit(MAX_SYNCED)
      .toArray();
    for (const { sessionId } of pending) {
      if (sessionId) await syncSession(sessionId);
    }
  } catch (error) {
    console.error("Could not check unpaid orders:", error);
  }
}

async function syncSession(sessionId: string) {
  try {
    const event = await checkSession(sessionId);
    if (event) await handlePaymentEvent(event);
  } catch (error) {
    const reason = error instanceof Error ? error.message : error;
    console.error(`Could not check Stripe session ${sessionId}:`, reason);
  }
}

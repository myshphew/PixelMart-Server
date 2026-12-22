import { ObjectId } from "mongodb";
import {
  mongoClient,
  orders,
  payments,
  products,
  users,
} from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import type { PaymentEvent } from "./gateway.js";

/** Only the gateway's signed events get here. Nothing else marks an order paid. */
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
    await failOrder(order._id);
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
        { $pullAll: { cart: productIds } },
        { session },
      );
    }),
  );
}

/** For orders whose payment page closed. Paid orders never change back. */
export async function failOrder(orderId: ObjectId) {
  await orders.updateOne(
    { _id: orderId, paymentStatus: "pending" },
    { $set: { paymentStatus: "failed", orderStatus: "cancelled" } },
  );
}

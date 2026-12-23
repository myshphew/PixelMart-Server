/** Paid and failed payments, for admins. Read-only. */
import type { Filter, ObjectId } from "mongodb";
import { orders, payments } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { findBuyers, type Buyer } from "../users/buyers.js";
import type { PaymentDocument } from "./payment.types.js";
import type { ListPaymentsQuery } from "./payment.validation.js";

export async function listPayments(query: ListPaymentsQuery) {
  const filter: Filter<PaymentDocument> = {};
  if (query.status) filter.status = query.status;
  if (query.search) {
    filter.transactionId = { $regex: escapeRegex(query.search), $options: "i" };
  }

  const [found, total] = await Promise.all([
    payments
      .find(filter)
      .sort({ validatedAt: -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit)
      .toArray(),
    payments.countDocuments(filter),
  ]);
  const buyerOf = await findBuyers(found.map(({ buyerId }) => buyerId));
  return toPage(
    found.map((payment) => toRow(payment, buyerOf(payment.buyerId))),
    total,
    query,
  );
}

export async function getPayment(id: ObjectId) {
  const payment = await payments.findOne({ _id: id });
  if (!payment) throw new ApiError(404, "Payment not found");

  const [order, buyerOf] = await Promise.all([
    orders.findOne({ _id: payment.orderId }),
    findBuyers([payment.buyerId]),
  ]);
  return {
    ...toRow(payment, buyerOf(payment.buyerId)),
    currency: payment.currency,
    sessionId: payment.details.sessionId,
    eventId: payment.details.eventId,
    orderTotal: order?.total ?? null,
  };
}

function toRow(payment: PaymentDocument, buyer: Buyer) {
  return {
    id: payment._id.toHexString(),
    transactionId: payment.transactionId,
    orderId: payment.orderId.toHexString(),
    buyer,
    gateway: payment.gateway,
    amount: payment.amount,
    status: payment.status,
    validatedAt: payment.validatedAt,
  };
}

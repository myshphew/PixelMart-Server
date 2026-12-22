import type { ObjectId } from "mongodb";

/** A payment the gateway confirmed. Never holds card or customer details. */
export type PaymentDocument = {
  _id: ObjectId;
  orderId: ObjectId;
  buyerId: ObjectId;
  gateway: "stripe";
  /** Unique, so the same payment can't be saved twice. */
  transactionId: string;
  /** Cents. */
  amount: number;
  currency: string;
  status: "paid";
  /** When we checked and accepted it. */
  validatedAt: Date;
  /** eventId is null when we asked Stripe, instead of Stripe telling us. */
  details: { eventId: string | null; sessionId: string };
};

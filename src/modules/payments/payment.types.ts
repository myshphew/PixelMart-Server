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
  details: { eventId: string; sessionId: string };
};

import type { ObjectId } from "mongodb";

export const PAYMENT_RESULTS = ["paid", "failed"] as const;

/** How a payment ended at the gateway. Never holds card or customer details. */
export type PaymentDocument = {
  _id: ObjectId;
  orderId: ObjectId;
  buyerId: ObjectId;
  gateway: "stripe";
  /**
   * Unique, so the same payment can't be saved twice. A failed one never got
   * a transaction, so it has the ID of its payment page.
   */
  transactionId: string;
  /** Cents. */
  amount: number;
  currency: string;
  status: (typeof PAYMENT_RESULTS)[number];
  /** When we checked and recorded it. */
  validatedAt: Date;
  /** eventId is null when we asked Stripe, instead of Stripe telling us. */
  details: { eventId: string | null; sessionId: string };
};

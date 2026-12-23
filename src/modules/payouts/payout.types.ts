import type { ObjectId } from "mongodb";

/** Money an admin sent to a seller outside PixelMart, and then recorded. */
export type PayoutDocument = {
  _id: ObjectId;
  sellerId: ObjectId;
  /** Integer cents. */
  amount: number;
  /** The bank's or wallet's own ID for the transfer. */
  reference: string;
  /** The admin who recorded it. */
  recordedBy: ObjectId;
  paidAt: Date;
};

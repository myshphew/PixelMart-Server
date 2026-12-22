import type { ObjectId } from "mongodb";

/** One per product and buyer. */
export type ReviewDocument = {
  _id: ObjectId;
  productId: ObjectId;
  buyerId: ObjectId;
  /** Whole number from 1 to 5. */
  rating: number;
  comment: string;
  /** Set when an admin removes it. It then no longer counts or shows. */
  removedAt: Date | null;
  removalReason: string | null;
  createdAt: Date;
  updatedAt: Date;
};

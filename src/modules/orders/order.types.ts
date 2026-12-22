import type { ObjectId } from "mongodb";

export const PAYMENT_STATUSES = ["pending", "paid", "failed"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type OrderStatus = "pending" | "completed" | "cancelled";

/**
 * One product in an order. The details are copied from the product when it is
 * bought, so later edits don't change anyone's history. Money is integer cents.
 */
export type OrderItem = {
  productId: ObjectId;
  name: string;
  thumbnail: string;
  fileType: string;
  fileSize: number;
  sellerId: ObjectId;
  sellerName: string;
  regularPrice: number;
  /** What the buyer pays. */
  price: number;
  /** PixelMart's share of the price. */
  commission: number;
  /** The seller's share of the price. */
  sellerNet: number;
  /** When the buyer downloaded it: the latest 50 times. */
  downloads: Date[];
};

export type OrderDocument = {
  _id: ObjectId;
  buyerId: ObjectId;
  items: OrderItem[];
  /** The regular prices together. */
  subtotal: number;
  discount: number;
  total: number;
  currency: "usd";
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  gateway: "stripe";
  /** The gateway's ID for this payment attempt. */
  sessionId: string | null;
  transactionId: string | null;
  paidAt: Date | null;
  createdAt: Date;
};

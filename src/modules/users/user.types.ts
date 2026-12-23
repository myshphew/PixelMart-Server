import type { ObjectId } from "mongodb";

export const ROLES = ["buyer", "seller", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const STATUSES = ["active", "blocked"] as const;
export type Status = (typeof STATUSES)[number];

export type SellerApplication = {
  storeName: string;
  storeDescription: string;
  category: string;
  portfolioUrl: string | null;
  phone: string;
  status: "pending" | "approved" | "rejected";
  submittedAt: Date;
  reviewedAt: Date | null;
  rejectionReason: string | null;
};

export type UserDocument = {
  _id: ObjectId;
  name: string;
  email: string;
  image?: string | null;
  phone?: string | null;
  bio?: string | null;
  role: Role;
  status: Status;
  createdAt: Date;
  sellerApplication?: SellerApplication;
  /** Every seller has one. */
  sellerProfile?: { storeName: string; description: string };
  /** Product IDs, oldest first. */
  wishlist?: ObjectId[];
  cart?: ObjectId[];
  /** See lockActiveAdmins. */
  adminLock?: number;
  /** See recordPayout. */
  payoutLock?: number;
};

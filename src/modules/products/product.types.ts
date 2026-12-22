import type { ObjectId } from "mongodb";

export const PRODUCT_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "archived",
] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

/** Prices are integer cents. */
export type ProductDocument = {
  _id: ObjectId;
  name: string;
  shortDescription: string;
  description: string;
  categoryId: ObjectId;
  tags: string[];
  software: string[];
  thumbnail: string;
  previewImages: string[];
  /** Where the file is stored. Never send this to anyone. */
  fileKey: string;
  fileType: string;
  /** Bytes. */
  fileSize: number;
  regularPrice: number;
  discountPrice: number | null;
  /** The discount price if set, otherwise the regular price. */
  finalPrice: number;
  sellerId: ObjectId;
  sellerName: string;
  status: ProductStatus;
  rejectionReason: string | null;
  totalSales: number;
  ratingAverage: number;
  ratingCount: number;
  /** When it was last sent for review. */
  submittedAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

import { z } from "zod";
import { idSchema, pageFields } from "../../utils/validation.js";
import { PRODUCT_STATUSES } from "./product.types.js";

export const productParams = z.object({ id: idSchema });

const price = z.coerce.number().min(0).max(1_000_000).optional();

/** Prices are in dollars, as in the shop's URL. */
export const listProductsQuery = z.object({
  ...pageFields,
  limit: pageFields.limit.default(12),
  search: z.string().trim().max(100).default(""),
  category: z.string().max(50).optional(),
  seller: idSchema.optional(),
  minPrice: price,
  maxPrice: price,
  rating: z.coerce.number().min(0).max(5).optional(),
  fileType: z.string().max(10).optional(),
  sort: z
    .enum(["newest", "best-selling", "price-asc", "price-desc"])
    .default("newest"),
});
export type ListProductsQuery = z.infer<typeof listProductsQuery>;

export const productReviewsQuery = z.object({
  ...pageFields,
  limit: pageFields.limit.default(5),
});

export const listAdminProductsQuery = z.object({
  ...pageFields,
  search: z.string().trim().max(100).default(""),
  status: z.enum(PRODUCT_STATUSES).optional(),
});
export type ListAdminProductsQuery = z.infer<typeof listAdminProductsQuery>;

export const productStatusBody = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved") }),
  z.object({ status: z.literal("archived") }),
  z.object({
    status: z.literal("rejected"),
    reason: z
      .string("Give a reason.")
      .trim()
      .min(1, "Give a reason.")
      .max(500, "Use 500 characters or fewer."),
  }),
]);
export type StatusChange = z.infer<typeof productStatusBody>;

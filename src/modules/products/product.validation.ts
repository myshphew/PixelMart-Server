import { z } from "zod";
import { idSchema, pageFields } from "../../utils/validation.js";
import { PRODUCT_STATUSES } from "./product.types.js";

export const productParams = z.object({ id: idSchema });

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

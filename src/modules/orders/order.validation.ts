import { z } from "zod";
import { idSchema, pageFields } from "../../utils/validation.js";
import { PAYMENT_STATUSES } from "./order.types.js";

export const listOrdersQuery = z.object(pageFields);
export type ListOrdersQuery = z.infer<typeof listOrdersQuery>;

export const listAdminOrdersQuery = z.object({
  ...pageFields,
  search: z.string().trim().max(100).default(""),
  status: z.enum(PAYMENT_STATUSES).optional(),
});
export type ListAdminOrdersQuery = z.infer<typeof listAdminOrdersQuery>;

/** No product means the whole cart. */
export const previewBody = z.object({ productId: idSchema.optional() });

/** Prices always come from the database. The total only shows what they saw. */
export const checkoutBody = z.object({
  productIds: z
    .array(idSchema)
    .min(1)
    .max(20)
    .refine((ids) => new Set(ids.map(String)).size === ids.length, "Repeated"),
  total: z.number().int().min(0),
});
export type CheckoutInput = z.infer<typeof checkoutBody>;

export const sessionParams = z.object({
  sessionId: z.string().regex(/^cs_\w{1,200}$/),
});

export const orderParams = z.object({ id: idSchema });
export const orderItemParams = z.object({ id: idSchema, productId: idSchema });

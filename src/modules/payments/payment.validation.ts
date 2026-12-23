import { z } from "zod";
import { idSchema, pageFields } from "../../utils/validation.js";
import { PAYMENT_RESULTS } from "./payment.types.js";

export const listPaymentsQuery = z.object({
  ...pageFields,
  search: z.string().trim().max(100).default(""),
  status: z.enum(PAYMENT_RESULTS).optional(),
});
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuery>;

export const paymentParams = z.object({ id: idSchema });

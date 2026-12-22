import { z } from "zod";
import { idSchema, pageFields } from "../../utils/validation.js";

/** No status filter: only confirmed payments are saved. */
export const listPaymentsQuery = z.object({
  ...pageFields,
  search: z.string().trim().max(100).default(""),
});
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuery>;

export const paymentParams = z.object({ id: idSchema });

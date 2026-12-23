import { z } from "zod";
import { idSchema, pageFields } from "../../utils/validation.js";

export const listPayoutsQuery = z.object(pageFields);
export type ListPayoutsQuery = z.infer<typeof listPayoutsQuery>;

export const listBalancesQuery = z.object({
  ...pageFields,
  /** "ready" leaves out sellers who can't be paid anything yet. */
  status: z.enum(["ready"]).optional(),
});
export type ListBalancesQuery = z.infer<typeof listBalancesQuery>;

/** The client's payout-schema.ts checks the same rules. */
export const payoutBody = z.object({
  sellerId: idSchema,
  amount: z.number("Enter an amount.").int().positive("Enter an amount."),
  reference: z
    .string("Add the transfer’s reference.")
    .trim()
    .min(3, "Use at least 3 characters.")
    .max(100, "Use 100 characters or fewer."),
});
export type NewPayout = z.infer<typeof payoutBody>;

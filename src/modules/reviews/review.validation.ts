import { z } from "zod";
import { idSchema, pageFields, reasonSchema } from "../../utils/validation.js";

export const reviewParams = z.object({ id: idSchema });
export const listMyReviewsQuery = z.object(pageFields);

export const sellerReviewsQuery = z.object({
  ...pageFields,
  productId: idSchema.optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});
export type SellerReviewsQuery = z.infer<typeof sellerReviewsQuery>;

export const adminReviewsQuery = z.object({
  ...pageFields,
  status: z.enum(["published", "removed"]).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});
export type AdminReviewsQuery = z.infer<typeof adminReviewsQuery>;

export const moderateBody = z.object({ reason: reasonSchema });

/** The client's review-schema.ts has the same rules. */
export const reviewBody = z.object({
  rating: z
    .int("Choose a rating.")
    .min(1, "Choose a rating.")
    .max(5, "Choose a rating."),
  comment: z
    .string("Write a few words.")
    .trim()
    .min(10, "Write at least 10 characters.")
    .max(1000, "Use 1,000 characters or fewer."),
});
export type ReviewInput = z.infer<typeof reviewBody>;

export const newReviewBody = reviewBody.extend({ productId: idSchema });
export type NewReview = z.infer<typeof newReviewBody>;

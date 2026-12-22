import { z } from "zod";
import { idSchema, pageFields } from "../../utils/validation.js";
import { CATEGORY_SLUGS } from "../categories/categories.js";

export const applicationBody = z.object({
  storeName: z
    .string("Enter a store name.")
    .trim()
    .min(2, "Use at least 2 characters.")
    .max(50, "Use 50 characters or fewer."),
  storeDescription: z
    .string("Describe your store.")
    .trim()
    .min(20, "Use at least 20 characters.")
    .max(500, "Use 500 characters or fewer."),
  category: z.enum(CATEGORY_SLUGS, "Choose a category."),
  portfolioUrl: z
    .union(
      [z.literal(""), z.url({ protocol: /^https?$/ }).max(300)],
      "Enter a full link that starts with https://",
    )
    .optional(),
  phone: z
    .string("Enter your phone number.")
    .trim()
    .regex(/^\+?[\d\s()-]{7,20}$/, "Enter a valid phone number."),
  acceptTerms: z.literal(true, "Accept the terms to apply."),
});
export type ApplicationInput = z.infer<typeof applicationBody>;

export const listApplicationsQuery = z.object({
  ...pageFields,
  status: z.enum(["pending", "approved", "rejected"]).optional(),
});
export type ListApplicationsQuery = z.infer<typeof listApplicationsQuery>;

export const applicationParams = z.object({ userId: idSchema });

export const reviewBody = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved") }),
  z.object({
    status: z.literal("rejected"),
    reason: z
      .string("Give a reason.")
      .trim()
      .min(1, "Give a reason.")
      .max(500, "Use 500 characters or fewer."),
  }),
]);
export type Review = z.infer<typeof reviewBody>;

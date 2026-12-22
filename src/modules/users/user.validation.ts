import { z } from "zod";
import { idSchema, pageFields } from "../../utils/validation.js";
import { ROLES, STATUSES } from "./user.types.js";

export const userParams = z.object({ id: idSchema });
export const savedProductParams = z.object({ productId: idSchema });

export const listUsersQuery = z.object({
  ...pageFields,
  search: z.string().trim().max(100).default(""),
  role: z.enum(ROLES).optional(),
  status: z.enum(STATUSES).optional(),
});
export type ListUsersQuery = z.infer<typeof listUsersQuery>;

/** Email, role and status can't be changed here. */
export const profileBody = z.object({
  name: z
    .string("Enter your name.")
    .trim()
    .min(1, "Enter your name.")
    .max(60, "Use 60 characters or fewer."),
  /** Only used for sellers. Same rules as in their application. */
  storeName: z
    .string()
    .trim()
    .min(2, "Use at least 2 characters.")
    .max(50, "Use 50 characters or fewer.")
    .optional(),
  image: z.union(
    [z.literal(""), z.url({ protocol: /^https$/ }).max(500)],
    "Enter a full link that starts with https://",
  ),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?[\d\s()-]{7,20})?$/, "Enter a valid phone number."),
  bio: z.string().trim().max(500, "Use 500 characters or fewer."),
});
export type ProfileInput = z.infer<typeof profileBody>;

export const roleBody = z.object({ role: z.enum(ROLES) });
export const statusBody = z.object({ status: z.enum(STATUSES) });

import { z } from "zod";
import { idSchema, pageFields } from "../../utils/validation.js";
import { ROLES, STATUSES } from "./user.types.js";

export const userParams = z.object({ id: idSchema });

export const listUsersQuery = z.object({
  ...pageFields,
  search: z.string().trim().max(100).default(""),
  role: z.enum(ROLES).optional(),
  status: z.enum(STATUSES).optional(),
});
export type ListUsersQuery = z.infer<typeof listUsersQuery>;

export const roleBody = z.object({ role: z.enum(ROLES) });
export const statusBody = z.object({ status: z.enum(STATUSES) });

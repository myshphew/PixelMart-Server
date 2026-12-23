import { ObjectId } from "mongodb";
import { z } from "zod";
import { ApiError } from "./ApiError.js";

/** Returns the checked data, or answers 400 with a message per field. */
export function parse<T extends z.ZodType>(schema: T, data: unknown) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const { path, message } of result.error.issues) {
    fields[path.join(".")] ??= message;
  }
  throw new ApiError(400, "Check the details and try again", { fields });
}

export const idSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid ID")
  .transform((id) => new ObjectId(id));

export const pageFields = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
};

/** Why something was rejected or removed. The other person sees it. */
export const reasonSchema = z
  .string("Give a reason.")
  .trim()
  .min(1, "Give a reason.")
  .max(500, "Use 500 characters or fewer.");

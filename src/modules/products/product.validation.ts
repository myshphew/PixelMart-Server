import { z } from "zod";
import { isHostedImage } from "../../config/images.js";
import { idSchema, pageFields } from "../../utils/validation.js";
import { UPLOAD_ID } from "../uploads/product-file.js";
import { PRODUCT_STATUSES } from "./product.types.js";

export const productParams = z.object({ id: idSchema });

const price = z.coerce.number().min(0).max(1_000_000).optional();

/** Prices are in dollars, as in the shop's URL. */
export const listProductsQuery = z.object({
  ...pageFields,
  limit: pageFields.limit.default(12),
  search: z.string().trim().max(100).default(""),
  category: z.string().max(50).optional(),
  seller: idSchema.optional(),
  minPrice: price,
  maxPrice: price,
  rating: z.coerce.number().min(0).max(5).optional(),
  fileType: z.string().max(10).optional(),
  sort: z
    .enum(["newest", "best-selling", "price-asc", "price-desc"])
    .default("newest"),
});
export type ListProductsQuery = z.infer<typeof listProductsQuery>;

export const productReviewsQuery = z.object({
  ...pageFields,
  limit: pageFields.limit.default(5),
});

export const listAdminProductsQuery = z.object({
  ...pageFields,
  search: z.string().trim().max(100).default(""),
  status: z.enum(PRODUCT_STATUSES).optional(),
});
export type ListAdminProductsQuery = z.infer<typeof listAdminProductsQuery>;

export const listSellerProductsQuery = listAdminProductsQuery;

export const productStatusBody = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("approved"),
    /** The version the admin looked at. */
    submittedAt: z.iso.datetime().transform((date) => new Date(date)),
  }),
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

const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `Use at least ${min} characters.`)
    .max(max, `Use ${max.toLocaleString("en-US")} characters or fewer.`);

/** Trimmed, without empty or repeated words. */
const words = z
  .array(z.string().trim().max(30, "Use 30 characters or fewer for each."))
  .transform((list) => {
    const byLowerCase = new Map<string, string>();
    for (const word of list) {
      const key = word.toLowerCase();
      if (word && !byLowerCase.has(key)) byLowerCase.set(key, word);
    }
    return [...byLowerCase.values()];
  })
  .refine((list) => list.length <= 10, "Use 10 or fewer.");

/** Only images uploaded through us, so they can't change after approval. */
const image = z.string("Upload an image.").refine(isHostedImage, "Upload an image.");

/** Cents. Stripe can't charge much less. */
const cents = z
  .int("Enter a price.")
  .min(100, "Use at least $1.")
  .max(1_000_000, "Use $10,000 or less.");

/** The client's product-schema.ts has the same rules. */
const productFields = z.object({
  name: text(3, 100),
  category: z.string("Choose a category."),
  shortDescription: text(10, 160),
  description: text(30, 5000),
  tags: words,
  software: words,
  thumbnail: image,
  previewImages: z
    .array(image)
    .min(1, "Add at least one preview image.")
    .max(6, "Use 6 images or fewer."),
  uploadId: z.string("Upload the file.").regex(UPLOAD_ID, "Upload the file."),
  regularPrice: cents,
  discountPrice: cents.nullable(),
});

type Prices = { regularPrice: number; discountPrice: number | null };
const isDiscountLower = ({ regularPrice, discountPrice }: Prices) =>
  discountPrice === null || discountPrice < regularPrice;
const discountError = {
  path: ["discountPrice"],
  message: "Use a price lower than the regular price.",
};

export const productBody = productFields.refine(isDiscountLower, discountError);
export type ProductInput = z.infer<typeof productBody>;

/** Without an uploadId, the product keeps its file. */
export const productUpdateBody = productFields
  .partial({ uploadId: true })
  .refine(isDiscountLower, discountError);
export type ProductUpdate = z.infer<typeof productUpdateBody>;

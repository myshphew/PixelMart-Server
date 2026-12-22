/** What sellers do with their own products. */
import { ObjectId } from "mongodb";
import { categories, products } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { readUpload } from "../uploads/product-file.js";
import type { UserDocument } from "../users/user.types.js";
import type { ProductDocument } from "./product.types.js";
import type { ProductInput } from "./product.validation.js";

/** New products wait for an admin's approval. */
export async function createProduct(seller: UserDocument, input: ProductInput) {
  const { category: slug, uploadId, ...details } = input;
  const category = await categories.findOne({ slug, isActive: true });
  if (!category) {
    throw new ApiError(400, "Check the details and try again", {
      fields: { category: "Choose a category." },
    });
  }

  const file = await readUpload(seller._id, uploadId);
  if (await products.findOne({ fileKey: file.fileKey })) {
    throw new ApiError(409, "This file already belongs to another product");
  }

  const now = new Date();
  const product: ProductDocument = {
    _id: new ObjectId(),
    ...details,
    ...file,
    categoryId: category._id,
    finalPrice: details.discountPrice ?? details.regularPrice,
    sellerId: seller._id,
    sellerName: seller.sellerProfile?.storeName ?? seller.name,
    status: "pending",
    rejectionReason: null,
    totalSales: 0,
    ratingAverage: 0,
    ratingCount: 0,
    submittedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  await products.insertOne(product);
  return { id: product._id.toHexString(), status: product.status };
}

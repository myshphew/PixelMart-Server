import { ObjectId } from "mongodb";
import type { ProductDocument } from "../src/modules/products/product.types.js";
import { products } from "./testDb.js";

export const fonts = { _id: new ObjectId(), name: "Fonts", slug: "fonts", isActive: true };
export const icons = { _id: new ObjectId(), name: "Icons", slug: "icons", isActive: true };

export async function addProduct(changes: Partial<ProductDocument> = {}) {
  const product: ProductDocument = {
    _id: new ObjectId(),
    name: "Halden Serif",
    shortDescription: "A typeface",
    description: "A typeface for headlines",
    categoryId: fonts._id,
    tags: [],
    software: [],
    thumbnail: "https://example.com/a.png",
    previewImages: [],
    fileKey: "secret/key.zip",
    fileType: "zip",
    fileSize: 1000,
    regularPrice: 3200,
    discountPrice: null,
    finalPrice: 3200,
    sellerId: new ObjectId(),
    sellerName: "Sample Type",
    status: "pending",
    rejectionReason: null,
    totalSales: 0,
    ratingAverage: 0,
    ratingCount: 0,
    submittedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...changes,
  };
  await products.insertOne(product);
  return product;
}

/** What sellers do with their own products. The seller's ID is in every query. */
import { isDeepStrictEqual } from "node:util";
import { ObjectId, type Filter } from "mongodb";
import { categories, products } from "../../config/db.js";
import { deleteFile } from "../../config/storage.js";
import { ApiError } from "../../utils/ApiError.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { readUpload } from "../uploads/product-file.js";
import { getStoreName } from "../users/user.service.js";
import type { UserDocument } from "../users/user.types.js";
import { deleteUnsoldProduct } from "./product.service.js";
import type { ProductDocument } from "./product.types.js";
import type {
  ListAdminProductsQuery,
  ProductInput,
  ProductUpdate,
} from "./product.validation.js";

export async function listSellerProducts(
  sellerId: ObjectId,
  query: ListAdminProductsQuery,
) {
  const filter: Filter<ProductDocument> = { sellerId };
  if (query.status) filter.status = query.status;
  if (query.search) {
    filter.name = { $regex: escapeRegex(query.search), $options: "i" };
  }

  const [found, total, allCategories] = await Promise.all([
    products
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit)
      .toArray(),
    products.countDocuments(filter),
    categories.find().toArray(),
  ]);
  const names = new Map(
    allCategories.map(({ _id, name }) => [_id.toHexString(), name]),
  );
  return toPage(
    found.map((product) => ({
      ...toRow(product),
      category: names.get(product.categoryId.toHexString()) ?? "Unknown",
    })),
    total,
    query,
  );
}

export async function getSellerProduct(sellerId: ObjectId, id: ObjectId) {
  const product = await findOwn(sellerId, id);
  const category = await categories.findOne({ _id: product.categoryId });
  return {
    ...toRow(product),
    category: { name: category?.name ?? "Unknown", slug: category?.slug ?? "" },
    shortDescription: product.shortDescription,
    description: product.description,
    tags: product.tags,
    software: product.software,
    previewImages: product.previewImages,
    fileType: product.fileType,
    fileSize: product.fileSize,
    discountPrice: product.discountPrice,
    updatedAt: product.updatedAt,
  };
}

/** Listed one by one, so fileKey can't leak out. */
function toRow(product: ProductDocument) {
  return {
    id: product._id.toHexString(),
    name: product.name,
    thumbnail: product.thumbnail,
    regularPrice: product.regularPrice,
    finalPrice: product.finalPrice,
    totalSales: product.totalSales,
    ratingAverage: product.ratingAverage,
    ratingCount: product.ratingCount,
    status: product.status,
    rejectionReason: product.rejectionReason,
    createdAt: product.createdAt,
  };
}

/** New products wait for an admin's approval. */
export async function createProduct(seller: UserDocument, input: ProductInput) {
  const { category, uploadId, ...details } = input;
  const categoryId = await findCategoryId(category);
  const file = await claimUpload(seller._id, uploadId);

  const now = new Date();
  const product: ProductDocument = {
    _id: new ObjectId(),
    ...details,
    ...file,
    categoryId,
    finalPrice: details.discountPrice ?? details.regularPrice,
    sellerId: seller._id,
    sellerName: getStoreName(seller),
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

/** An approved product keeps its place in the shop if none of these change. */
const REVIEWED_FIELDS = [
  "name",
  "shortDescription",
  "description",
  "thumbnail",
  "previewImages",
  "regularPrice",
  "discountPrice",
] as const;

export async function updateProduct(
  sellerId: ObjectId,
  id: ObjectId,
  input: ProductUpdate,
) {
  const { category, uploadId, ...details } = input;
  const product = await findOwn(sellerId, id);
  const categoryId = await findCategoryId(category);
  const newFile = uploadId ? await claimUpload(sellerId, uploadId) : null;

  const needsReview =
    product.status !== "approved" ||
    newFile !== null ||
    !categoryId.equals(product.categoryId) ||
    REVIEWED_FIELDS.some(
      (field) => !isDeepStrictEqual(details[field], product[field]),
    );
  const releasedFile = newFile ? getReleasedFile(product) : null;

  const now = new Date();
  const { matchedCount } = await products.updateOne(
    // Nothing is saved if an admin or another tab got there first.
    {
      _id: id,
      sellerId,
      status: product.status,
      updatedAt: product.updatedAt,
    },
    {
      $set: {
        ...details,
        ...newFile,
        ...(releasedFile && { releasedFile }),
        ...(needsReview && {
          status: "pending" as const,
          rejectionReason: null,
          submittedAt: now,
        }),
        categoryId,
        finalPrice: details.discountPrice ?? details.regularPrice,
        updatedAt: now,
      },
    },
  );
  if (!matchedCount) {
    throw new ApiError(
      409,
      "This product changed while you were editing. Reload the page and try again.",
    );
  }

  if (newFile && releasedFile?.fileKey !== product.fileKey) {
    await deleteFile(product.fileKey);
  }
  return {
    id: id.toHexString(),
    status: needsReview ? ("pending" as const) : product.status,
  };
}

/** The file buyers should keep getting while a new one waits for review. */
function getReleasedFile(product: ProductDocument) {
  if (product.releasedFile) return product.releasedFile;
  const { status, totalSales, fileKey, fileType } = product;
  const wasOnSale =
    status === "approved" || status === "archived" || totalSales > 0;
  return wasOnSale ? { fileKey, fileType } : null;
}

/** Deletes an unsold product. A sold one is archived, so buyers keep theirs. */
export async function removeSellerProduct(sellerId: ObjectId, id: ObjectId) {
  const product = await findOwn(sellerId, id);
  if (await deleteUnsoldProduct(product)) return { result: "deleted" };
  await products.updateOne(
    { _id: id, sellerId },
    { $set: { status: "archived", rejectionReason: null } },
  );
  return { result: "archived" };
}

/** Another seller's product looks the same as one that doesn't exist. */
async function findOwn(sellerId: ObjectId, id: ObjectId) {
  const product = await products.findOne({ _id: id, sellerId });
  if (!product) throw new ApiError(404, "Product not found");
  return product;
}

async function findCategoryId(slug: string) {
  const category = await categories.findOne({ slug, isActive: true });
  if (category) return category._id;
  throw new ApiError(400, "Check the details and try again", {
    fields: { category: "Choose a category." },
  });
}

/** An uploaded file that no product uses yet. */
async function claimUpload(sellerId: ObjectId, uploadId: string) {
  const file = await readUpload(sellerId, uploadId);
  const { fileKey } = file;
  const user = await products.findOne({
    $or: [{ fileKey }, { "releasedFile.fileKey": fileKey }],
  });
  if (user) throw new ApiError(409, "This file already belongs to another product");
  return file;
}

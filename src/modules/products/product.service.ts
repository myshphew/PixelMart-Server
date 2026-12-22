import type { Filter, ObjectId } from "mongodb";
import { categories, orders, products } from "../../config/db.js";
import { deleteFile } from "../../config/storage.js";
import { ApiError } from "../../utils/ApiError.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import type { ProductDocument, ProductStatus } from "./product.types.js";
import type {
  ListAdminProductsQuery,
  StatusChange,
} from "./product.validation.js";

export async function listAdminProducts(query: ListAdminProductsQuery) {
  const filter: Filter<ProductDocument> = {};
  if (query.status) filter.status = query.status;
  if (query.search) {
    const match = { $regex: escapeRegex(query.search), $options: "i" };
    filter.$or = [{ name: match }, { sellerName: match }];
  }

  const [found, total, allCategories] = await Promise.all([
    products
      .find(filter)
      .sort({ submittedAt: -1, _id: -1 })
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
    found.map((product) => toAdminRow(product, names)),
    total,
    query,
  );
}

/** Listed one by one, so fileKey can't leak out. */
function toAdminRow(product: ProductDocument, categoryNames: Map<string, string>) {
  return {
    id: product._id.toHexString(),
    name: product.name,
    thumbnail: product.thumbnail,
    previewImages: product.previewImages,
    shortDescription: product.shortDescription,
    description: product.description,
    category: categoryNames.get(product.categoryId.toHexString()) ?? "Unknown",
    tags: product.tags,
    software: product.software,
    fileType: product.fileType,
    fileSize: product.fileSize,
    regularPrice: product.regularPrice,
    finalPrice: product.finalPrice,
    sellerName: product.sellerName,
    status: product.status,
    rejectionReason: product.rejectionReason,
    totalSales: product.totalSales,
    submittedAt: product.submittedAt,
  };
}

/** Which statuses a product can have before each change. */
const allowedFrom: Record<StatusChange["status"], ProductStatus[]> = {
  approved: ["pending", "rejected", "archived"],
  rejected: ["pending", "approved"],
  archived: ["approved"],
};

export async function changeProductStatus(id: ObjectId, change: StatusChange) {
  const isApproval = change.status === "approved";
  // The conditions are part of the update, so two admins can't clash, and a
  // seller can't slip in a change while an admin is reading.
  const before = await products.findOneAndUpdate(
    {
      _id: id,
      status: { $in: allowedFrom[change.status] },
      ...(isApproval && { submittedAt: change.submittedAt }),
    },
    {
      $set: {
        status: change.status,
        rejectionReason: change.status === "rejected" ? change.reason : null,
      },
      // Buyers get the new file from now on.
      ...(isApproval && { $unset: { releasedFile: "" } }),
    },
  );
  if (before) {
    if (isApproval && before.releasedFile) {
      await deleteFile(before.releasedFile.fileKey);
    }
    return { id: id.toHexString(), status: change.status };
  }

  const product = await products.findOne({ _id: id });
  if (!product) throw new ApiError(404, "Product not found");
  if (allowedFrom[change.status].includes(product.status)) {
    throw new ApiError(
      409,
      "The seller changed this product after you opened it. Close it and look again.",
    );
  }
  throw new ApiError(
    409,
    `This product is ${product.status}, so it can’t be ${change.status}`,
  );
}

/** Deletes a product and its file. False if anyone bought it or is paying now. */
export async function deleteUnsoldProduct(product: ProductDocument) {
  const { _id } = product;
  const order = await orders.findOne({
    "items.productId": _id,
    paymentStatus: { $in: ["pending", "paid"] },
  });
  if (order) return false;

  const { deletedCount } = await products.deleteOne({ _id, totalSales: 0 });
  if (!deletedCount) return false;

  await deleteFile(product.fileKey);
  if (product.releasedFile) await deleteFile(product.releasedFile.fileKey);
  return true;
}

export async function deleteProduct(id: ObjectId) {
  const product = await products.findOne({ _id: id });
  if (!product) throw new ApiError(404, "Product not found");
  if (await deleteUnsoldProduct(product)) return;
  throw new ApiError(
    409,
    "This product has sales or an open payment, so it can only be archived. Buyers still need their download.",
  );
}

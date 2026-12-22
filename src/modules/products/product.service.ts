import type { Filter, ObjectId } from "mongodb";
import { categories, products } from "../../config/db.js";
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
  // The current status is part of the update, so two admins can't clash.
  const { matchedCount } = await products.updateOne(
    { _id: id, status: { $in: allowedFrom[change.status] } },
    {
      $set: {
        status: change.status,
        rejectionReason: change.status === "rejected" ? change.reason : null,
      },
    },
  );
  if (matchedCount) return { id: id.toHexString(), status: change.status };

  const product = await products.findOne({ _id: id });
  if (!product) throw new ApiError(404, "Product not found");
  throw new ApiError(
    409,
    `This product is ${product.status}, so it can’t be ${change.status}`,
  );
}

/** TODO: also delete the stored file once uploads exist. */
export async function deleteProduct(id: ObjectId) {
  const { deletedCount } = await products.deleteOne({ _id: id, totalSales: 0 });
  if (deletedCount) return;

  const product = await products.findOne({ _id: id });
  if (!product) throw new ApiError(404, "Product not found");
  throw new ApiError(
    409,
    "This product has sales, so it can only be archived. Buyers still need their download.",
  );
}

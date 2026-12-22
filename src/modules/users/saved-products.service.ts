/** The wishlist and the cart: lists of product IDs kept on the user. */
import type { ObjectId } from "mongodb";
import { products, users } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { onSale } from "../products/on-sale.js";
import { getCategories, toSummary } from "../products/shop.service.js";
import type { UserDocument } from "./user.types.js";

export type SavedList = "wishlist" | "cart";

const MAX_SAVED = { wishlist: 100, cart: 20 } satisfies Record<SavedList, number>;

/** Adding something twice changes nothing. */
export async function saveProduct(
  user: UserDocument,
  list: SavedList,
  productId: ObjectId,
) {
  if (!(await products.findOne({ _id: productId, ...onSale }))) {
    throw new ApiError(404, "This product is no longer available");
  }
  const max = MAX_SAVED[list];
  const { matchedCount } = await users.updateOne(
    {
      _id: user._id,
      $or: [{ [list]: productId }, { [`${list}.${max - 1}`]: { $exists: false } }],
    },
    { $addToSet: { [list]: productId } },
  );
  if (!matchedCount) {
    throw new ApiError(409, `Your ${list} is full. It can hold ${max} products.`);
  }
}

export async function unsaveProduct(
  user: UserDocument,
  list: SavedList,
  productId: ObjectId,
) {
  await users.updateOne({ _id: user._id }, { $pull: { [list]: productId } });
}

/** Newest first. Products that left the shop are skipped, not deleted. */
export async function findSavedProducts(user: UserDocument, list: SavedList) {
  const ids = user[list] ?? [];
  const found = await products
    .find({ _id: { $in: ids }, ...onSale })
    .toArray();
  const byId = new Map(found.map((product) => [product._id.toHexString(), product]));
  return ids
    .map((id) => byId.get(id.toHexString()))
    .filter((product) => product !== undefined)
    .reverse();
}

export async function listSavedProducts(user: UserDocument, list: SavedList) {
  const [found, names] = await Promise.all([
    findSavedProducts(user, list),
    getCategories(),
  ]);
  return found.map((product) => toSummary(product, names));
}

/** Whether a product is in one of the user's lists. */
export const isSaved = (
  user: UserDocument,
  list: SavedList,
  productId: ObjectId,
) => (user[list] ?? []).some((id) => id.equals(productId));

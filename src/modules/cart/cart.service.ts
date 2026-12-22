import type { ObjectId } from "mongodb";
import { products } from "../../config/db.js";
import { assertCanBuy, getTotals } from "../orders/quote.js";
import { getCategories, toSummary } from "../products/shop.service.js";
import { findSavedProducts, saveProduct } from "../users/saved-products.service.js";
import type { UserDocument } from "../users/user.types.js";

/** Each product once: there's no reason to buy the same file twice. */
export async function getCart(user: UserDocument) {
  const [found, names] = await Promise.all([
    findSavedProducts(user, "cart"),
    getCategories(),
  ]);
  return {
    items: found.map((product) => toSummary(product, names)),
    ...getTotals(found),
  };
}

export async function addToCart(user: UserDocument, productId: ObjectId) {
  const product = await products.findOne({ _id: productId });
  if (product) await assertCanBuy(user._id, [product]);
  await saveProduct(user, "cart", productId);
}

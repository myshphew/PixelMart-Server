import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import { savedProductParams } from "../users/user.validation.js";
import {
  listSavedProducts,
  saveProduct,
  unsaveProduct,
} from "../users/saved-products.service.js";

/** GET /api/wishlist (buyer) */
export const getWishlist: RequestHandler = async (req, res) => {
  res.json(await listSavedProducts(getUser(req), "wishlist"));
};

/** PUT /api/wishlist/:productId (buyer) */
export const putWishlistItem: RequestHandler = async (req, res) => {
  const { productId } = parse(savedProductParams, req.params);
  await saveProduct(getUser(req), "wishlist", productId);
  res.status(204).end();
};

/** DELETE /api/wishlist/:productId (buyer) */
export const deleteWishlistItem: RequestHandler = async (req, res) => {
  const { productId } = parse(savedProductParams, req.params);
  await unsaveProduct(getUser(req), "wishlist", productId);
  res.status(204).end();
};

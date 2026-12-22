import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import { unsaveProduct } from "../users/saved-products.service.js";
import { savedProductParams } from "../users/user.validation.js";
import { addToCart, getCart } from "./cart.service.js";

/** GET /api/cart (buyer) */
export const getMyCart: RequestHandler = async (req, res) => {
  res.json(await getCart(getUser(req)));
};

/** POST /api/cart (buyer) */
export const postCartItem: RequestHandler = async (req, res) => {
  const { productId } = parse(savedProductParams, req.body);
  await addToCart(getUser(req), productId);
  res.status(204).end();
};

/** DELETE /api/cart/:productId (buyer) */
export const deleteCartItem: RequestHandler = async (req, res) => {
  const { productId } = parse(savedProductParams, req.params);
  await unsaveProduct(getUser(req), "cart", productId);
  res.status(204).end();
};

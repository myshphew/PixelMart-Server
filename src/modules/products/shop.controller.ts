import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import { findPurchase } from "../orders/order.service.js";
import { findOwnReviews } from "../reviews/my-review.service.js";
import { listProductReviews } from "../reviews/review.service.js";
import { isSaved } from "../users/saved-products.service.js";
import {
  listProductsQuery,
  productParams,
  productReviewsQuery,
} from "./product.validation.js";
import {
  getShopProduct,
  listFeatured,
  listProducts,
  listTrending,
} from "./shop.service.js";

/** GET /api/products */
export const getProducts: RequestHandler = async (req, res) => {
  res.json(await listProducts(parse(listProductsQuery, req.query)));
};

/** GET /api/products/featured */
export const getFeatured: RequestHandler = async (_req, res) => {
  res.json(await listFeatured());
};

/** GET /api/products/trending */
export const getTrending: RequestHandler = async (_req, res) => {
  res.json(await listTrending());
};

/** GET /api/products/:id */
export const getProduct: RequestHandler = async (req, res) => {
  res.json(await getShopProduct(parse(productParams, req.params).id));
};

/** GET /api/products/:id/reviews */
export const getReviews: RequestHandler = async (req, res) => {
  const { id } = parse(productParams, req.params);
  res.json(await listProductReviews(id, parse(productReviewsQuery, req.query)));
};

/** GET /api/products/:id/buyer-state (buyer): what they did with this product */
export const getBuyerState: RequestHandler = async (req, res) => {
  const { id } = parse(productParams, req.params);
  const user = getUser(req);
  const [purchase, ownReviews] = await Promise.all([
    findPurchase(user._id, id),
    findOwnReviews(user._id, [id]),
  ]);
  res.json({
    isInWishlist: isSaved(user, "wishlist", id),
    isInCart: isSaved(user, "cart", id),
    /** The order they bought it in, or null. */
    orderId: purchase?._id.toHexString() ?? null,
    review: ownReviews.get(id.toHexString()) ?? null,
  });
};

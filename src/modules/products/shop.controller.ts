import type { RequestHandler } from "express";
import { parse } from "../../utils/validation.js";
import { listProductReviews } from "../reviews/review.service.js";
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

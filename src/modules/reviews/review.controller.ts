import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import { listAdminReviews, moderateReview } from "./admin-review.service.js";
import {
  createReview,
  deleteReview,
  listEligible,
  listMyReviews,
  updateReview,
} from "./my-review.service.js";
import { listLatestReviews } from "./review.service.js";
import { listReviewedProducts, listSellerReviews } from "./seller-review.service.js";
import {
  adminReviewsQuery,
  listMyReviewsQuery,
  moderateBody,
  newReviewBody,
  reviewBody,
  reviewParams,
  sellerReviewsQuery,
} from "./review.validation.js";

/** GET /api/reviews/latest */
export const getLatestReviews: RequestHandler = async (_req, res) => {
  res.json(await listLatestReviews());
};

/** GET /api/reviews/seller (seller) */
export const getSellerReviews: RequestHandler = async (req, res) => {
  const query = parse(sellerReviewsQuery, req.query);
  res.json(await listSellerReviews(getUser(req)._id, query));
};

/** GET /api/reviews/seller/products (seller) */
export const getReviewedProducts: RequestHandler = async (req, res) => {
  res.json(await listReviewedProducts(getUser(req)._id));
};

/** GET /api/reviews/me (buyer) */
export const getMyReviews: RequestHandler = async (req, res) => {
  const query = parse(listMyReviewsQuery, req.query);
  res.json(await listMyReviews(getUser(req)._id, query));
};

/** GET /api/reviews/eligible (buyer) */
export const getEligible: RequestHandler = async (req, res) => {
  res.json(await listEligible(getUser(req)._id));
};

/** POST /api/reviews (buyer) */
export const postReview: RequestHandler = async (req, res) => {
  const input = parse(newReviewBody, req.body);
  res.status(201).json(await createReview(getUser(req)._id, input));
};

/** PATCH /api/reviews/:id (buyer) */
export const patchReview: RequestHandler = async (req, res) => {
  const { id } = parse(reviewParams, req.params);
  const input = parse(reviewBody, req.body);
  res.json(await updateReview(getUser(req)._id, id, input));
};

/** DELETE /api/reviews/:id (buyer) */
export const removeReview: RequestHandler = async (req, res) => {
  const { id } = parse(reviewParams, req.params);
  await deleteReview(getUser(req)._id, id);
  res.status(204).end();
};

/** GET /api/reviews (admin) */
export const getReviews: RequestHandler = async (req, res) => {
  res.json(await listAdminReviews(parse(adminReviewsQuery, req.query)));
};

/** DELETE /api/reviews/:id/moderate (admin) */
export const deleteAsAdmin: RequestHandler = async (req, res) => {
  const { id } = parse(reviewParams, req.params);
  const { reason } = parse(moderateBody, req.body);
  await moderateReview(id, reason);
  res.status(204).end();
};

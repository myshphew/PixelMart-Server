import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import {
  createReview,
  deleteReview,
  listEligible,
  listMyReviews,
  updateReview,
} from "./my-review.service.js";
import { listLatestReviews } from "./review.service.js";
import {
  listMyReviewsQuery,
  newReviewBody,
  reviewBody,
  reviewParams,
} from "./review.validation.js";

/** GET /api/reviews/latest */
export const getLatestReviews: RequestHandler = async (_req, res) => {
  res.json(await listLatestReviews());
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

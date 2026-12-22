import type { RequestHandler } from "express";
import { listLatestReviews } from "./review.service.js";

/** GET /api/reviews/latest */
export const getLatestReviews: RequestHandler = async (_req, res) => {
  res.json(await listLatestReviews());
};

import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { getBuyerStats } from "./buyer-stats.service.js";
import { getSellerStats } from "./seller-stats.service.js";
import { getAdminStats, getPublicStats } from "./stats.service.js";

/** GET /api/stats/admin (admin) */
export const adminStats: RequestHandler = async (_req, res) => {
  res.json(await getAdminStats());
};

/** GET /api/stats/seller (seller) */
export const sellerStats: RequestHandler = async (req, res) => {
  res.json(await getSellerStats(getUser(req)._id));
};

/** GET /api/stats/buyer (buyer) */
export const buyerStats: RequestHandler = async (req, res) => {
  res.json(await getBuyerStats(getUser(req)._id));
};

/** GET /api/stats/public */
export const publicStats: RequestHandler = async (_req, res) => {
  res.json(await getPublicStats());
};

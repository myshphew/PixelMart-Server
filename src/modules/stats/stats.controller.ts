import type { RequestHandler } from "express";
import { getAdminStats, getPublicStats } from "./stats.service.js";

/** GET /api/stats/admin (admin) */
export const adminStats: RequestHandler = async (_req, res) => {
  res.json(await getAdminStats());
};

/** GET /api/stats/public */
export const publicStats: RequestHandler = async (_req, res) => {
  res.json(await getPublicStats());
};

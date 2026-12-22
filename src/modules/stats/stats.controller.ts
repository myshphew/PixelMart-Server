import type { RequestHandler } from "express";
import { getAdminStats } from "./stats.service.js";

/** GET /api/stats/admin (admin) */
export const adminStats: RequestHandler = async (_req, res) => {
  res.json(await getAdminStats());
};

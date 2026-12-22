import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import { listOrdersQuery } from "../orders/order.validation.js";
import { getEarnings, listEarnings } from "./earnings.service.js";

/** GET /api/earnings/me (seller) */
export const getMyEarnings: RequestHandler = async (req, res) => {
  res.json(await getEarnings(getUser(req)._id));
};

/** GET /api/earnings/me/history (seller): one row per month */
export const getMyHistory: RequestHandler = async (req, res) => {
  const query = parse(listOrdersQuery, req.query);
  res.json(await listEarnings(getUser(req)._id, query));
};

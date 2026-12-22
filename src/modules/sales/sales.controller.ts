import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import { listOrdersQuery } from "../orders/order.validation.js";
import { listSales } from "./sales.service.js";

/** GET /api/sales/me (seller) */
export const getMySales: RequestHandler = async (req, res) => {
  const query = parse(listOrdersQuery, req.query);
  res.json(await listSales(getUser(req)._id, query));
};

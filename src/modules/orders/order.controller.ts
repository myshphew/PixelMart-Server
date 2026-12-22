import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import { downloadItem, getOrder, listOrders } from "./order.service.js";
import {
  listOrdersQuery,
  orderItemParams,
  orderParams,
} from "./order.validation.js";

/** GET /api/orders/me */
export const getMyOrders: RequestHandler = async (req, res) => {
  const query = parse(listOrdersQuery, req.query);
  res.json(await listOrders(getUser(req)._id, query));
};

/** GET /api/orders/me/:id */
export const getMyOrder: RequestHandler = async (req, res) => {
  const { id } = parse(orderParams, req.params);
  res.json(await getOrder(getUser(req)._id, id));
};

/** POST /api/orders/me/:id/items/:productId/download */
export const postDownload: RequestHandler = async (req, res) => {
  const { id, productId } = parse(orderItemParams, req.params);
  res.json(await downloadItem(getUser(req)._id, id, productId));
};

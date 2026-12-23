import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import { getAdminOrder, listAdminOrders } from "./admin-order.service.js";
import {
  getOrderBySession,
  previewOrder,
  startCheckout,
} from "./checkout.service.js";
import { downloadItem, getOrder, listOrders } from "./order.service.js";
import {
  checkoutBody,
  listAdminOrdersQuery,
  listOrdersQuery,
  orderItemParams,
  orderParams,
  previewBody,
  sessionParams,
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

/** POST /api/orders/preview (buyer): what checkout would cost */
export const postPreview: RequestHandler = async (req, res) => {
  const { productId } = parse(previewBody, req.body);
  res.json(await previewOrder(getUser(req), productId));
};

/** POST /api/orders/checkout (buyer): opens a payment page */
export const postCheckout: RequestHandler = async (req, res) => {
  res.json(await startCheckout(getUser(req), parse(checkoutBody, req.body)));
};

/** GET /api/orders/by-session/:sessionId */
export const getBySession: RequestHandler = async (req, res) => {
  const { sessionId } = parse(sessionParams, req.params);
  res.json(await getOrderBySession(getUser(req)._id, sessionId));
};

/** GET /api/orders (admin) */
export const getOrders: RequestHandler = async (req, res) => {
  res.json(await listAdminOrders(parse(listAdminOrdersQuery, req.query)));
};

/** GET /api/orders/:id (admin) */
export const getOrderById: RequestHandler = async (req, res) => {
  const { id } = parse(orderParams, req.params);
  res.json(await getAdminOrder(id));
};

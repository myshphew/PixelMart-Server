import { Router } from "express";
import { verifyBuyer, verifyToken } from "../../middlewares/auth.js";
import { limitPerMinute } from "../../middlewares/rateLimit.js";
import {
  getBySession,
  getMyOrder,
  getMyOrders,
  postCheckout,
  postDownload,
  postPreview,
} from "./order.controller.js";

export const orderRoutes = Router();

orderRoutes.use(verifyToken);

// For every role: a buyer who becomes a seller keeps what they bought.
orderRoutes.get("/me", getMyOrders);
orderRoutes.get("/me/:id", getMyOrder);
orderRoutes.post("/me/:id/items/:productId/download", postDownload);
orderRoutes.get("/by-session/:sessionId", getBySession);

orderRoutes.post("/preview", verifyBuyer, postPreview);
orderRoutes.post("/checkout", verifyBuyer, limitPerMinute(10), postCheckout);

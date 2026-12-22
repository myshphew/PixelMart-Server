import { Router } from "express";
import { verifyToken } from "../../middlewares/auth.js";
import { getMyOrder, getMyOrders, postDownload } from "./order.controller.js";

export const orderRoutes = Router();

orderRoutes.use(verifyToken);

// For every role: a buyer who becomes a seller keeps what they bought.
orderRoutes.get("/me", getMyOrders);
orderRoutes.get("/me/:id", getMyOrder);
orderRoutes.post("/me/:id/items/:productId/download", postDownload);

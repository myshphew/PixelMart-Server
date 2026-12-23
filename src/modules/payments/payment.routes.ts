import { Router } from "express";
import { verifyAdmin, verifyToken } from "../../middlewares/auth.js";
import { getPaymentById, getPayments } from "./payment.controller.js";

/** The webhook is separate: see payment.webhook.ts. */
export const paymentRoutes = Router();

paymentRoutes.use(verifyToken, verifyAdmin);

paymentRoutes.get("/", getPayments);
paymentRoutes.get("/:id", getPaymentById);

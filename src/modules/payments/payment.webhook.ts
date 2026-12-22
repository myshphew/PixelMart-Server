import express, { Router, type RequestHandler } from "express";
import { readEvent } from "./gateway.js";
import { handlePaymentEvent } from "./payment.service.js";

/** POST /api/payments/webhook (Stripe) */
const postWebhook: RequestHandler = async (req, res) => {
  const event = readEvent(req.body, req.get("stripe-signature"));
  if (event) await handlePaymentEvent(event);
  res.json({ received: true });
};

/** Use before express.json(): the signature covers the body's exact bytes. */
export const paymentWebhook = Router();
paymentWebhook.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  postWebhook,
);

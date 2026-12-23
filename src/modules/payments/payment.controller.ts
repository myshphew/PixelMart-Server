import type { RequestHandler } from "express";
import { parse } from "../../utils/validation.js";
import { getPayment, listPayments } from "./admin-payment.service.js";
import { listPaymentsQuery, paymentParams } from "./payment.validation.js";

/** GET /api/payments (admin) */
export const getPayments: RequestHandler = async (req, res) => {
  res.json(await listPayments(parse(listPaymentsQuery, req.query)));
};

/** GET /api/payments/:id (admin) */
export const getPaymentById: RequestHandler = async (req, res) => {
  const { id } = parse(paymentParams, req.params);
  res.json(await getPayment(id));
};

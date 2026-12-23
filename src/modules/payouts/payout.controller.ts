import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import { getBalance, HOLD_DAYS, listBalances } from "./balance.service.js";
import {
  listPayouts,
  listSellerPayouts,
  recordPayout,
} from "./payout.service.js";
import {
  listBalancesQuery,
  listPayoutsQuery,
  payoutBody,
} from "./payout.validation.js";

/** GET /api/payouts/me/balance (seller) */
export const getMyBalance: RequestHandler = async (req, res) => {
  const balance = await getBalance(getUser(req)._id);
  res.json({ ...balance, holdDays: HOLD_DAYS });
};

/** GET /api/payouts/me (seller) */
export const getMyPayouts: RequestHandler = async (req, res) => {
  const query = parse(listPayoutsQuery, req.query);
  res.json(await listSellerPayouts(getUser(req)._id, query));
};

/** GET /api/payouts/balances (admin): what each seller is owed */
export const getBalances: RequestHandler = async (req, res) => {
  res.json(await listBalances(parse(listBalancesQuery, req.query)));
};

/** GET /api/payouts (admin) */
export const getPayouts: RequestHandler = async (req, res) => {
  res.json(await listPayouts(parse(listPayoutsQuery, req.query)));
};

/** POST /api/payouts (admin) */
export const postPayout: RequestHandler = async (req, res) => {
  const payout = await recordPayout(
    getUser(req)._id,
    parse(payoutBody, req.body),
  );
  res.status(201).json(payout);
};

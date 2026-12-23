import { Router } from "express";
import {
  verifyAdmin,
  verifySeller,
  verifyToken,
} from "../../middlewares/auth.js";
import {
  getBalances,
  getMyBalance,
  getMyPayouts,
  getPayouts,
  postPayout,
} from "./payout.controller.js";

export const payoutRoutes = Router();

payoutRoutes.use(verifyToken);

payoutRoutes.get("/me", verifySeller, getMyPayouts);
payoutRoutes.get("/me/balance", verifySeller, getMyBalance);

payoutRoutes.get("/", verifyAdmin, getPayouts);
payoutRoutes.post("/", verifyAdmin, postPayout);
payoutRoutes.get("/balances", verifyAdmin, getBalances);

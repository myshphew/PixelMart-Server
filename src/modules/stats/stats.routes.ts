import { Router } from "express";
import {
  verifyAdmin,
  verifyBuyer,
  verifySeller,
  verifyToken,
} from "../../middlewares/auth.js";
import {
  adminStats,
  buyerStats,
  publicStats,
  sellerStats,
} from "./stats.controller.js";

export const statsRoutes = Router();

statsRoutes.get("/admin", verifyToken, verifyAdmin, adminStats);
statsRoutes.get("/seller", verifyToken, verifySeller, sellerStats);
statsRoutes.get("/buyer", verifyToken, verifyBuyer, buyerStats);
statsRoutes.get("/public", publicStats);

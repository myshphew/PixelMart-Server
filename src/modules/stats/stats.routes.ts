import { Router } from "express";
import { verifyAdmin, verifySeller, verifyToken } from "../../middlewares/auth.js";
import { adminStats, publicStats, sellerStats } from "./stats.controller.js";

export const statsRoutes = Router();

statsRoutes.get("/admin", verifyToken, verifyAdmin, adminStats);
statsRoutes.get("/seller", verifyToken, verifySeller, sellerStats);
statsRoutes.get("/public", publicStats);

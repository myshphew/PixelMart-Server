import { Router } from "express";
import { verifyAdmin, verifyToken } from "../../middlewares/auth.js";
import { adminStats, publicStats } from "./stats.controller.js";

export const statsRoutes = Router();

statsRoutes.get("/admin", verifyToken, verifyAdmin, adminStats);
statsRoutes.get("/public", publicStats);

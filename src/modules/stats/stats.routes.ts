import { Router } from "express";
import { verifyAdmin, verifyToken } from "../../middlewares/auth.js";
import { adminStats } from "./stats.controller.js";

export const statsRoutes = Router();

statsRoutes.get("/admin", verifyToken, verifyAdmin, adminStats);

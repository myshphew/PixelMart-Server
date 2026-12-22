import { Router } from "express";
import { verifySeller, verifyToken } from "../../middlewares/auth.js";
import { getMySales } from "./sales.controller.js";

export const salesRoutes = Router();

salesRoutes.get("/me", verifyToken, verifySeller, getMySales);

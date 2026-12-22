import { Router } from "express";
import { verifySeller, verifyToken } from "../../middlewares/auth.js";
import { getMyEarnings, getMyHistory } from "./earnings.controller.js";

export const earningsRoutes = Router();

earningsRoutes.use(verifyToken, verifySeller);

earningsRoutes.get("/me", getMyEarnings);
earningsRoutes.get("/me/history", getMyHistory);

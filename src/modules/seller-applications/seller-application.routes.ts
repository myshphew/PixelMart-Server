import { Router } from "express";
import {
  verifyAdmin,
  verifyBuyer,
  verifyToken,
} from "../../middlewares/auth.js";
import {
  getApplications,
  getMyApplication,
  patchApplication,
  postApplication,
} from "./seller-application.controller.js";

export const sellerApplicationRoutes = Router();

sellerApplicationRoutes.use(verifyToken);

sellerApplicationRoutes.post("/", verifyBuyer, postApplication);
sellerApplicationRoutes.get("/me", getMyApplication);

sellerApplicationRoutes.get("/", verifyAdmin, getApplications);
sellerApplicationRoutes.patch("/:userId", verifyAdmin, patchApplication);

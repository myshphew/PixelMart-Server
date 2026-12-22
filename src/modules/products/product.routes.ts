import { Router } from "express";
import { verifyAdmin, verifyToken } from "../../middlewares/auth.js";
import {
  getAdminProducts,
  patchProductStatus,
  removeProduct,
} from "./product.controller.js";

export const productRoutes = Router();

// Each route has its own checks, as the public ones will need none.
productRoutes.get("/admin", verifyToken, verifyAdmin, getAdminProducts);
productRoutes.patch("/:id/status", verifyToken, verifyAdmin, patchProductStatus);
productRoutes.delete("/:id", verifyToken, verifyAdmin, removeProduct);

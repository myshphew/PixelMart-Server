import { Router } from "express";
import {
  verifyAdmin,
  verifyBuyer,
  verifySeller,
  verifyToken,
} from "../../middlewares/auth.js";
import {
  getAdminProducts,
  patchProductStatus,
  postProduct,
  removeProduct,
} from "./product.controller.js";
import {
  getBuyerState,
  getFeatured,
  getProduct,
  getProducts,
  getReviews,
  getTrending,
} from "./shop.controller.js";

export const productRoutes = Router();

productRoutes.get("/", getProducts);
productRoutes.post("/", verifyToken, verifySeller, postProduct);
productRoutes.get("/featured", getFeatured);
productRoutes.get("/trending", getTrending);

// Above /:id, which would take "admin" for an ID.
productRoutes.get("/admin", verifyToken, verifyAdmin, getAdminProducts);
productRoutes.patch("/:id/status", verifyToken, verifyAdmin, patchProductStatus);
productRoutes.delete("/:id", verifyToken, verifyAdmin, removeProduct);

productRoutes.get("/:id", getProduct);
productRoutes.get("/:id/reviews", getReviews);
productRoutes.get("/:id/buyer-state", verifyToken, verifyBuyer, getBuyerState);

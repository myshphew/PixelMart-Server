import { Router } from "express";
import {
  requireRole,
  verifyAdmin,
  verifyBuyer,
  verifySeller,
  verifyToken,
} from "../../middlewares/auth.js";
import {
  getAdminProducts,
  getMyProduct,
  getMyProducts,
  patchProduct,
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

// Above /:id, which would take "admin" or "mine" for an ID.
productRoutes.get("/admin", verifyToken, verifyAdmin, getAdminProducts);
productRoutes.patch("/:id/status", verifyToken, verifyAdmin, patchProductStatus);
productRoutes.get("/mine", verifyToken, verifySeller, getMyProducts);
productRoutes.get("/mine/:id", verifyToken, verifySeller, getMyProduct);
productRoutes.patch("/:id", verifyToken, verifySeller, patchProduct);
productRoutes.delete(
  "/:id",
  verifyToken,
  requireRole("admin", "seller"),
  removeProduct,
);

productRoutes.get("/:id", getProduct);
productRoutes.get("/:id/reviews", getReviews);
productRoutes.get("/:id/buyer-state", verifyToken, verifyBuyer, getBuyerState);

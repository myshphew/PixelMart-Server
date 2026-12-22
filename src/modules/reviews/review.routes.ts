import { Router } from "express";
import {
  verifyAdmin,
  verifyBuyer,
  verifySeller,
  verifyToken,
} from "../../middlewares/auth.js";
import {
  deleteAsAdmin,
  getEligible,
  getLatestReviews,
  getMyReviews,
  getReviewedProducts,
  getReviews,
  getSellerReviews,
  patchReview,
  postReview,
  removeReview,
} from "./review.controller.js";

export const reviewRoutes = Router();

reviewRoutes.get("/latest", getLatestReviews);

reviewRoutes.use(verifyToken);

reviewRoutes.get("/seller", verifySeller, getSellerReviews);
reviewRoutes.get("/seller/products", verifySeller, getReviewedProducts);

reviewRoutes.get("/", verifyAdmin, getReviews);
reviewRoutes.delete("/:id/moderate", verifyAdmin, deleteAsAdmin);

reviewRoutes.use(verifyBuyer);

reviewRoutes.get("/me", getMyReviews);
reviewRoutes.get("/eligible", getEligible);
reviewRoutes.post("/", postReview);
reviewRoutes.patch("/:id", patchReview);
reviewRoutes.delete("/:id", removeReview);

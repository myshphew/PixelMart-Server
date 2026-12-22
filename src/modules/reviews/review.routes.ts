import { Router } from "express";
import { verifyBuyer, verifyToken } from "../../middlewares/auth.js";
import {
  getEligible,
  getLatestReviews,
  getMyReviews,
  patchReview,
  postReview,
  removeReview,
} from "./review.controller.js";

export const reviewRoutes = Router();

reviewRoutes.get("/latest", getLatestReviews);

reviewRoutes.use(verifyToken, verifyBuyer);

reviewRoutes.get("/me", getMyReviews);
reviewRoutes.get("/eligible", getEligible);
reviewRoutes.post("/", postReview);
reviewRoutes.patch("/:id", patchReview);
reviewRoutes.delete("/:id", removeReview);

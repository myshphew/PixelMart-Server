import { Router } from "express";
import { getFeaturedSellers, getSellerProfile } from "./seller.controller.js";

export const sellerRoutes = Router();

sellerRoutes.get("/featured", getFeaturedSellers);
sellerRoutes.get("/:id", getSellerProfile);

import { Router } from "express";
import { verifyBuyer, verifyToken } from "../../middlewares/auth.js";
import {
  deleteWishlistItem,
  getWishlist,
  putWishlistItem,
} from "./wishlist.controller.js";

export const wishlistRoutes = Router();

wishlistRoutes.use(verifyToken, verifyBuyer);

wishlistRoutes.get("/", getWishlist);
wishlistRoutes.put("/:productId", putWishlistItem);
wishlistRoutes.delete("/:productId", deleteWishlistItem);

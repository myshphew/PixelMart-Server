import { Router } from "express";
import { verifyBuyer, verifyToken } from "../../middlewares/auth.js";
import { deleteCartItem, getMyCart, postCartItem } from "./cart.controller.js";

export const cartRoutes = Router();

cartRoutes.use(verifyToken, verifyBuyer);

cartRoutes.get("/", getMyCart);
cartRoutes.post("/", postCartItem);
cartRoutes.delete("/:productId", deleteCartItem);

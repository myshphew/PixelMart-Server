import { Router } from "express";
import { verifySeller, verifyToken } from "../../middlewares/auth.js";
import { limitPerMinute } from "../../middlewares/rateLimit.js";
import { postImage, postProductFile, receiveImage } from "./upload.controller.js";

export const uploadRoutes = Router();

uploadRoutes.use(verifyToken, verifySeller, limitPerMinute(30));

uploadRoutes.post("/image", receiveImage, postImage);
uploadRoutes.post("/product-file", postProductFile);

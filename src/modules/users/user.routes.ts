import { Router } from "express";
import { verifyAdmin, verifyToken } from "../../middlewares/auth.js";
import {
  getMe,
  getUsers,
  patchMe,
  patchRole,
  patchStatus,
} from "./user.controller.js";

export const userRoutes = Router();

userRoutes.use(verifyToken);

userRoutes.get("/me", getMe);
userRoutes.patch("/me", patchMe);

userRoutes.get("/", verifyAdmin, getUsers);
userRoutes.patch("/:id/role", verifyAdmin, patchRole);
userRoutes.patch("/:id/status", verifyAdmin, patchStatus);

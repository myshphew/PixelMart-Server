import { Router } from "express";
import { listCategories } from "./category.service.js";

export const categoryRoutes = Router();

/** GET /api/categories */
categoryRoutes.get("/", async (_req, res) => {
  res.json(await listCategories());
});

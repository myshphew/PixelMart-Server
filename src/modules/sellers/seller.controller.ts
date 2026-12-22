import type { RequestHandler } from "express";
import { z } from "zod";
import { idSchema, parse } from "../../utils/validation.js";
import { getSeller, listFeaturedSellers } from "./seller.service.js";

/** GET /api/sellers/featured */
export const getFeaturedSellers: RequestHandler = async (_req, res) => {
  res.json(await listFeaturedSellers());
};

/** GET /api/sellers/:id */
export const getSellerProfile: RequestHandler = async (req, res) => {
  const { id } = parse(z.object({ id: idSchema }), req.params);
  res.json(await getSeller(id));
};

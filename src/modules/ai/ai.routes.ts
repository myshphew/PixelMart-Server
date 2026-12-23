import { Router } from "express";
import { z } from "zod";
import { limitVisitorsPerMinute } from "../../middlewares/rateLimit.js";
import { parse } from "../../utils/validation.js";
import { recommend } from "./ai.service.js";

const needBody = z.object({
  need: z
    .string("Describe what you need first.")
    .trim()
    .min(1, "Describe what you need first.")
    .max(300, "Use 300 characters or fewer."),
});

export const aiRoutes = Router();

/** POST /api/ai/recommend. Every call costs money, so it has a limit. */
aiRoutes.post("/recommend", limitVisitorsPerMinute(10), async (req, res) => {
  res.json(await recommend(parse(needBody, req.body).need));
});

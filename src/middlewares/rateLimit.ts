import { rateLimit } from "express-rate-limit";
import { ApiError } from "../utils/ApiError.js";
import { getUser } from "./auth.js";

/** Use after verifyToken: each user has their own limit per minute. */
export const limitPerMinute = (limit: number) =>
  rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => getUser(req)._id.toHexString(),
    handler: (_req, _res, next) => {
      next(new ApiError(429, "Too many tries. Wait a minute and try again."));
    },
  });

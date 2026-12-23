import { rateLimit, type Options } from "express-rate-limit";
import { ApiError } from "../utils/ApiError.js";
import { getUser } from "./auth.js";

const perMinute = (limit: number, options: Partial<Options> = {}) =>
  rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new ApiError(429, "Too many tries. Wait a minute and try again."));
    },
    ...options,
  });

/** Use after verifyToken: each user has their own limit per minute. */
export const limitPerMinute = (limit: number) =>
  perMinute(limit, {
    keyGenerator: (req) => getUser(req)._id.toHexString(),
  });

/** For routes without login: each IP address has its own limit per minute. */
export const limitVisitorsPerMinute = (limit: number) => perMinute(limit);

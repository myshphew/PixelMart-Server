import type { ErrorRequestHandler, RequestHandler } from "express";
import { ApiError } from "../utils/ApiError.js";

export const notFound: RequestHandler = (req) => {
  throw new ApiError(404, `No route for ${req.method} ${req.path}`);
};

/** Every error ends up here. Unexpected ones are logged, never shown. */
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof ApiError) {
    res
      .status(error.status)
      .json({ message: error.message, ...error.details });
    return;
  }

  // Express's own errors, such as a body that isn't valid JSON.
  if (error?.expose === true && error.status >= 400 && error.status < 500) {
    res.status(error.status).json({ message: "Invalid request" });
    return;
  }

  console.error(error);
  res.status(500).json({ message: "Something went wrong" });
};

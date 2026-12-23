import type { RequestHandler } from "express";
import { mongoClient } from "../config/db.js";

/**
 * Use before every route that needs the database. The driver never retries a failed first
 * connection, so without this one bad moment would break every later request.
 * Does nothing while connected.
 */
export const connectDb: RequestHandler = async (_req, _res, next) => {
  await mongoClient.connect();
  next();
};

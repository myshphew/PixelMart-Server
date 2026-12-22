import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import {
  listApplications,
  reviewApplication,
  submitApplication,
} from "./seller-application.service.js";
import {
  applicationBody,
  applicationParams,
  listApplicationsQuery,
  reviewBody,
} from "./seller-application.validation.js";

/** POST /api/seller-applications (buyer) */
export const postApplication: RequestHandler = async (req, res) => {
  const input = parse(applicationBody, req.body);
  res.status(201).json(await submitApplication(getUser(req)._id, input));
};

/** GET /api/seller-applications/me: null when they never applied. */
export const getMyApplication: RequestHandler = (req, res) => {
  res.json(getUser(req).sellerApplication ?? null);
};

/** GET /api/seller-applications (admin) */
export const getApplications: RequestHandler = async (req, res) => {
  res.json(await listApplications(parse(listApplicationsQuery, req.query)));
};

/** PATCH /api/seller-applications/:userId (admin) */
export const patchApplication: RequestHandler = async (req, res) => {
  const { userId } = parse(applicationParams, req.params);
  res.json(await reviewApplication(userId, parse(reviewBody, req.body)));
};

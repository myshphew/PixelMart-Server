import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import {
  changeRole,
  changeStatus,
  getUserDetails,
  listUsers,
  toProfile,
  updateProfile,
} from "./user.service.js";
import {
  listUsersQuery,
  profileBody,
  roleBody,
  statusBody,
  userParams,
} from "./user.validation.js";

/** GET /api/users/me */
export const getMe: RequestHandler = (req, res) => {
  res.json(toProfile(getUser(req)));
};

/** PATCH /api/users/me */
export const patchMe: RequestHandler = async (req, res) => {
  const input = parse(profileBody, req.body);
  res.json(await updateProfile(getUser(req), input));
};

/** GET /api/users (admin) */
export const getUsers: RequestHandler = async (req, res) => {
  res.json(await listUsers(parse(listUsersQuery, req.query)));
};

/** GET /api/users/:id (admin) */
export const getUserById: RequestHandler = async (req, res) => {
  const { id } = parse(userParams, req.params);
  res.json(await getUserDetails(id));
};

/** PATCH /api/users/:id/role (admin) */
export const patchRole: RequestHandler = async (req, res) => {
  const { id } = parse(userParams, req.params);
  const { role } = parse(roleBody, req.body);
  res.json(await changeRole(id, role));
};

/** PATCH /api/users/:id/status (admin) */
export const patchStatus: RequestHandler = async (req, res) => {
  const { id } = parse(userParams, req.params);
  const { status } = parse(statusBody, req.body);
  res.json(await changeStatus(id, status));
};

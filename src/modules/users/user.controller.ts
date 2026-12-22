import type { RequestHandler } from "express";
import { getUser } from "../../middlewares/auth.js";
import { parse } from "../../utils/validation.js";
import { changeRole, changeStatus, listUsers } from "./user.service.js";
import {
  listUsersQuery,
  roleBody,
  statusBody,
  userParams,
} from "./user.validation.js";

/** GET /api/users/me */
export const getMe: RequestHandler = (req, res) => {
  const { _id, name, email, image, phone, bio, role, status } = getUser(req);

  // Fields are listed one by one, so new private ones can't leak out.
  res.json({
    id: _id.toHexString(),
    name,
    email,
    image: image ?? null,
    phone: phone ?? null,
    bio: bio ?? null,
    role,
    status,
  });
};

/** GET /api/users (admin) */
export const getUsers: RequestHandler = async (req, res) => {
  res.json(await listUsers(parse(listUsersQuery, req.query)));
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

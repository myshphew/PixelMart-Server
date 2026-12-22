import type { Request, RequestHandler } from "express";
import { createRemoteJWKSet, errors, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { users } from "../config/db.js";
import { env } from "../config/env.js";
import type { Role } from "../modules/users/user.types.js";
import { ApiError } from "../utils/ApiError.js";

/** Better Auth's public keys. jose caches them. */
const jwks = createRemoteJWKSet(new URL("/api/auth/jwks", env.CLIENT_URL));

async function getUserId(token: string) {
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: env.CLIENT_URL,
      audience: env.CLIENT_URL,
      algorithms: ["EdDSA"],
    });
    return payload.sub ?? "";
  } catch (error) {
    if (isKeyServerDown(error)) {
      console.error("Could not load Better Auth's public keys:", error);
      throw new ApiError(503, "Login checks are unavailable. Try again soon.");
    }
    throw new ApiError(401, "Invalid or expired token");
  }
}

/** True when we couldn't get the keys, so the token itself may be fine. */
function isKeyServerDown(error: unknown) {
  return (
    !(error instanceof errors.JOSEError) ||
    error instanceof errors.JWKSTimeout ||
    error.code === errors.JOSEError.code
  );
}

/** Requires a signed-in user who isn't blocked, and sets req.user. */
export const verifyToken: RequestHandler = async (req, _res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new ApiError(401, "Missing token");

  const id = await getUserId(token);
  if (!ObjectId.isValid(id)) throw new ApiError(401, "Invalid token");

  // The database decides role and status, not the token. That way a block or
  // role change applies at once instead of when the token expires.
  const user = await users.findOne({ _id: new ObjectId(id) });
  if (!user) throw new ApiError(401, "User not found");
  if (user.status !== "active") {
    throw new ApiError(403, "Account blocked", { code: "ACCOUNT_BLOCKED" });
  }

  req.user = user;
  next();
};

/** Use after verifyToken. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!roles.includes(getUser(req).role)) {
      throw new ApiError(403, "You don’t have access to this");
    }
    next();
  };
}

export const verifyBuyer = requireRole("buyer");
export const verifySeller = requireRole("seller");
export const verifyAdmin = requireRole("admin");

/** The signed-in user, for handlers that run after verifyToken. */
export function getUser(req: Request) {
  if (!req.user) throw new ApiError(401, "Login required");
  return req.user;
}

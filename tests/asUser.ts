import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { ObjectId } from "mongodb";
import request from "supertest";
import { vi } from "vitest";
import { app } from "../src/app.js";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { users } from "./testDb.js";

const CLIENT = "http://client.test";
const keys = await generateKeyPair("EdDSA");
const jwk = { ...(await exportJWK(keys.publicKey)), kid: "k1", alg: "EdDSA" };
vi.stubGlobal("fetch", async () => Response.json({ keys: [jwk] }));

export async function addUser(changes: Partial<UserDocument> = {}) {
  const _id = new ObjectId();
  const user: UserDocument = {
    _id,
    name: "Test",
    email: `${_id.toHexString()}@example.com`,
    role: "buyer",
    status: "active",
    createdAt: new Date(),
    ...changes,
  };
  await users.insertOne(user);
  return user;
}

export const tokenFor = (user: UserDocument) =>
  new SignJWT({ sub: user._id.toHexString() })
    .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
    .setIssuer(CLIENT)
    .setAudience(CLIENT)
    .setExpirationTime("5m")
    .sign(keys.privateKey);

/** Calls the API as this user. */
export async function call(
  user: UserDocument,
  method: "get" | "post" | "put" | "patch" | "delete",
  path: string,
  body?: object,
) {
  const token = await tokenFor(user);
  return request(app)
    [method](`/api${path}`)
    .auth(token, { type: "bearer" })
    .send(body);
}

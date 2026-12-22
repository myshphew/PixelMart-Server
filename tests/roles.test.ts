import { randomBytes } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { MongoClient, ObjectId } from "mongodb";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";

/**
 * These rules depend on real MongoDB transactions, so they need a database:
 * TEST_MONGODB_URI=... npm test
 * They use a new, randomly named database and drop it afterwards.
 */
const uri = process.env.TEST_MONGODB_URI;
const client = new MongoClient(uri ?? "mongodb://unused.test");
const db = client.db(`pixelmart_test_${randomBytes(4).toString("hex")}`);
const users = db.collection<UserDocument>("users");
const sessions = db.collection<{ userId: ObjectId }>("session");

vi.mock("../src/config/db.js", () => ({
  get mongoClient() { return client; },
  get users() { return users; },
  get sessions() { return sessions; },
}));
const { app } = await import("../src/app.js");

const CLIENT = "http://client.test";
const keys = await generateKeyPair("EdDSA");
const jwk = { ...(await exportJWK(keys.publicKey)), kid: "k1", alg: "EdDSA" };
vi.stubGlobal("fetch", async () => Response.json({ keys: [jwk] }));

async function addUser(changes: Partial<UserDocument> = {}) {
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

async function call(
  user: UserDocument,
  method: "get" | "post" | "patch",
  path: string,
  body?: object,
) {
  const token = await new SignJWT({ sub: user._id.toHexString() })
    .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
    .setIssuer(CLIENT)
    .setAudience(CLIENT)
    .setExpirationTime("5m")
    .sign(keys.privateKey);
  return request(app)
    [method](`/api${path}`)
    .auth(token, { type: "bearer" })
    .send(body);
}

const load = (user: UserDocument) => users.findOne({ _id: user._id });

const form = {
  storeName: "Pixel Studio",
  storeDescription: "Icons and templates for small teams.",
  category: "icons",
  portfolioUrl: "https://example.com",
  phone: "+880 1700 000000",
  acceptTerms: true,
};

describe.skipIf(!uri)("roles", () => {
  let admin: UserDocument;
  let buyer: UserDocument;

  beforeEach(async () => {
    await users.deleteMany({});
    await sessions.deleteMany({});
    admin = await addUser({ role: "admin" });
    buyer = await addUser({ name: "Buyer (one)" });
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  const apply = (changes = {}) =>
    call(buyer, "post", "/seller-applications", { ...form, ...changes });
  const review = (body: object) =>
    call(admin, "patch", `/seller-applications/${buyer._id}`, body);

  it("keeps buyers and sellers out of every admin route", async () => {
    const seller = await addUser({ role: "seller" });
    for (const user of [buyer, seller]) {
      const results = await Promise.all([
        call(user, "get", "/users"),
        call(user, "patch", `/users/${user._id}/role`, { role: "admin" }),
        call(user, "patch", `/users/${admin._id}/status`, {
          status: "blocked",
        }),
        call(user, "get", "/seller-applications"),
        call(user, "patch", `/seller-applications/${user._id}`, {
          status: "approved",
        }),
      ]);
      expect(results.map((res) => res.status)).toEqual(Array(5).fill(403));
    }
    expect((await load(buyer))?.role).toBe("buyer");
  });

  it("makes a buyer a seller when the application is approved", async () => {
    expect((await call(buyer, "get", "/seller-applications/me")).body).toBeNull();
    expect((await apply({ role: "admin" })).status).toBe(201);
    expect((await load(buyer))?.role).toBe("buyer");
    expect((await apply()).status).toBe(409);

    const list = await call(admin, "get", "/seller-applications?status=pending");
    expect(list.body).toMatchObject({ total: 1, page: 1, totalPages: 1 });

    expect((await review({ status: "approved" })).status).toBe(200);
    expect(await load(buyer)).toMatchObject({
      role: "seller",
      sellerProfile: { storeName: "Pixel Studio" },
    });
    expect((await review({ status: "approved" })).status).toBe(409);
    expect((await apply()).status).toBe(403);
  });

  it("needs a reason to reject, then lets the buyer apply again", async () => {
    await apply();
    expect((await review({ status: "rejected" })).status).toBe(400);
    expect((await review({ status: "rejected", reason: "No work" })).status).toBe(200);
    const mine = await call(buyer, "get", "/seller-applications/me");
    expect(mine.body).toMatchObject({
      status: "rejected",
      rejectionReason: "No work",
    });
    expect((await load(buyer))?.role).toBe("buyer");
    expect((await apply()).body).toMatchObject({
      status: "pending",
      rejectionReason: null,
    });
  });

  it("accepts only one of two applications sent together", async () => {
    const results = await Promise.all([apply(), apply()]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
  });

  it("explains which form fields are wrong", async () => {
    const res = await apply({
      storeName: "",
      category: "cars",
      portfolioUrl: "javascript:alert(1)",
      phone: "abc",
      acceptTerms: false,
    });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(
      ["acceptTerms", "category", "phone", "portfolioUrl", "storeName"],
    );
  });

  it("changes roles, but not past a pending application", async () => {
    const path = `/users/${buyer._id}/role`;
    await apply();
    expect((await call(admin, "patch", path, { role: "admin" })).status).toBe(409);
    await review({ status: "rejected", reason: "No" });

    expect((await call(admin, "patch", path, { role: "owner" })).status).toBe(400);
    const res = await call(admin, "patch", path, { role: "seller" });
    expect(res.body.role).toBe("seller");
    expect((await load(buyer))?.sellerProfile?.storeName).toBe(buyer.name);
  });

  it("blocks at once, signs the user out, and unblocks", async () => {
    await sessions.insertMany([{ userId: buyer._id }, { userId: admin._id }]);
    const path = `/users/${buyer._id}/status`;
    expect((await call(admin, "patch", path, { status: "blocked" })).status).toBe(200);
    expect(await sessions.countDocuments({ userId: buyer._id })).toBe(0);
    expect(await sessions.countDocuments({ userId: admin._id })).toBe(1);
    expect((await call(buyer, "get", "/users/me")).status).toBe(403);
    await call(admin, "patch", path, { status: "active" });
    expect((await call(buyer, "get", "/users/me")).status).toBe(200);
  });

  it("never loses the only active admin", async () => {
    await addUser({ role: "admin", status: "blocked" });
    const path = `/users/${admin._id}`;
    expect((await call(admin, "patch", `${path}/role`, { role: "buyer" })).status).toBe(409);
    expect((await call(admin, "patch", `${path}/status`, { status: "blocked" })).status).toBe(409);
  });

  it("keeps one admin when two demote each other together", async () => {
    const other = await addUser({ role: "admin" });
    const statuses = await Promise.all([
      call(admin, "patch", `/users/${other._id}/role`, { role: "buyer" }),
      call(other, "patch", `/users/${admin._id}/role`, { role: "buyer" }),
    ]).then((results) => results.map((res) => res.status));
    expect(statuses).toContain(200);
    expect(await users.countDocuments({ role: "admin" })).toBe(1);
  });

  it("searches, filters and pages through users without private fields", async () => {
    const get = async (query: string) =>
      (await call(admin, "get", `/users?${query}`)).body;
    expect((await get("search=(one)")).total).toBe(1);
    expect((await get("search=.*")).total).toBe(0);
    expect((await get("role=admin")).total).toBe(1);
    const page = await get("limit=1&page=2");
    expect(page).toMatchObject({ total: 2, totalPages: 2, page: 2 });
    expect(Object.keys(page.items[0]).sort()).toEqual(
      ["createdAt", "email", "id", "image", "name", "role", "status"],
    );
    expect((await call(admin, "get", "/users?limit=9999")).status).toBe(400);
    expect((await call(admin, "patch", "/users/nope/role", { role: "buyer" })).status).toBe(400);
    expect((await call(admin, "patch", `/users/${new ObjectId()}/role`, { role: "buyer" })).status).toBe(404);
  });
});

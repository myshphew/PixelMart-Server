import express from "express";
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { ObjectId } from "mongodb";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const findOne = vi.hoisted(() => vi.fn());
vi.mock("../src/config/db.js", () => ({
  users: { findOne },
  mongoClient: { connect: async () => {} },
}));

const { app } = await import("../src/app.js");
const { requireRole, verifyAdmin, verifyToken } = await import(
  "../src/middlewares/auth.js"
);
const { errorHandler } = await import("../src/middlewares/errorHandler.js");

const CLIENT = "http://client.test";
const keys = await generateKeyPair("EdDSA");
const otherKeys = await generateKeyPair("EdDSA");
const jwk = { ...(await exportJWK(keys.publicKey)), kid: "k1", alg: "EdDSA" };

const fetchKeys = vi.fn(async () => Response.json({ keys: [jwk] }));
vi.stubGlobal("fetch", fetchKeys);

const user = {
  _id: new ObjectId(),
  name: "Test",
  email: "test@example.com",
  role: "buyer",
  status: "active",
  privateNote: "must never be sent",
};

type TokenOptions = {
  claims?: JWTPayload;
  audience?: string;
  issuer?: string;
  expires?: string;
  key?: CryptoKey;
};

function createToken({
  claims = {},
  audience = CLIENT,
  issuer = CLIENT,
  expires = "15m",
  key = keys.privateKey,
}: TokenOptions = {}) {
  return new SignJWT({ sub: user._id.toHexString(), ...claims })
    .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
    .setIssuedAt()
    .setIssuer(issuer)
    .setAudience(audience)
    .setExpirationTime(expires)
    .sign(key);
}

const getMe = (token: string) =>
  request(app).get("/api/users/me").auth(token, { type: "bearer" });

beforeEach(() => {
  findOne.mockReset().mockResolvedValue(user);
});

describe("verifyToken", () => {
  // Runs first, before jose has cached the keys.
  it("answers 503, not 401, when the keys can't be loaded", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchKeys.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await getMe(await createToken())).status).toBe(503);
    log.mockRestore();
  });

  it("lets a signed-in user through, without private fields", async () => {
    const res = await getMe(await createToken());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: user.email, role: "buyer" });
    expect(res.body).not.toHaveProperty("privateNote");
  });

  it("refuses a request without a token", async () => {
    expect((await request(app).get("/api/users/me")).status).toBe(401);
  });

  it.each([
    ["expired", { expires: "-1m" }],
    ["from another issuer", { issuer: "http://evil.test" }],
    ["for another audience", { audience: "http://evil.test" }],
    ["signed with another key", { key: otherKeys.privateKey }],
    ["with a strange user ID", { claims: { sub: "not-an-id" } }],
  ] satisfies [string, TokenOptions][])(
    "refuses a token %s",
    async (_name, options) => {
      expect((await getMe(await createToken(options))).status).toBe(401);
      expect(findOne).not.toHaveBeenCalled();
    },
  );

  it("refuses unsigned tokens and nonsense", async () => {
    const encode = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${encode({ alg: "none" })}.${encode({ sub: user._id })}.`;
    expect((await getMe(unsigned)).status).toBe(401);
    expect((await getMe("nonsense")).status).toBe(401);
  });

  it("refuses a deleted user", async () => {
    findOne.mockResolvedValue(null);
    expect((await getMe(await createToken())).status).toBe(401);
  });

  it("refuses a blocked user whose token is still valid", async () => {
    findOne.mockResolvedValue({ ...user, status: "blocked" });
    const res = await getMe(await createToken());
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ACCOUNT_BLOCKED");
  });
});

describe("requireRole", () => {
  const testApp = express()
    .get("/admin", verifyToken, verifyAdmin, (_req, res) => {
      res.json({ ok: true });
    })
    .get("/unsafe", requireRole("admin"), (_req, res) => {
      res.json({ ok: true });
    })
    .use(errorHandler);

  const openAdmin = async (claims?: JWTPayload) =>
    request(testApp)
      .get("/admin")
      .auth(await createToken({ claims }), { type: "bearer" });

  it("lets the right role in", async () => {
    findOne.mockResolvedValue({ ...user, role: "admin" });
    expect((await openAdmin()).status).toBe(200);
  });

  it("trusts the database's role, not the token's", async () => {
    expect((await openAdmin({ role: "admin" })).status).toBe(403);
  });

  it("stays closed if verifyToken was forgotten", async () => {
    expect((await request(testApp).get("/unsafe")).status).toBe(401);
  });
});

describe("app", () => {
  it("allows only the client's origin", async () => {
    const res = await request(app).get("/").set("Origin", "http://evil.test");
    expect(res.headers["access-control-allow-origin"]).toBe(CLIENT);
  });

  it("answers bad JSON and unknown routes with clean errors", async () => {
    const bad = await request(app)
      .post("/api/users/me")
      .type("json")
      .send("{oops");
    expect(bad.status).toBe(400);
    expect((await request(app).get("/api/nope")).status).toBe(404);
  });

  it("hides the details of unexpected errors", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    findOne.mockRejectedValue(new Error("secret database detail"));
    const res = await getMe(await createToken());
    expect(res.status).toBe(500);
    expect(res.text).not.toContain("secret");
    log.mockRestore();
  });
});

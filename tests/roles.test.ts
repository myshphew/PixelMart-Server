import { ObjectId } from "mongodb";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addUser, call } from "./asUser.js";
import { addOrder } from "./addOrder.js";
import { addProduct, fonts, icons } from "./addProduct.js";
import { app } from "../src/app.js";
import request from "supertest";
import {
  categories,
  dropTestDb,
  orders,
  products,
  sessions,
  testUri,
  users,
} from "./testDb.js";

// These rules depend on real MongoDB transactions, so they need a database.
vi.mock("../src/config/db.js", () => import("./testDb.js"));
vi.mock("../src/config/storage.js", () => ({
  createDownloadUrl: async (key: string) => `https://files.test/${key}`,
}));

const load = (user: UserDocument) => users.findOne({ _id: user._id });

const form = {
  storeName: "Pixel Studio",
  storeDescription: "Icons and templates for small teams.",
  category: "icons",
  portfolioUrl: "https://example.com",
  phone: "+880 1700 000000",
  acceptTerms: true,
};

describe.skipIf(!testUri)("roles", () => {
  let admin: UserDocument;
  let buyer: UserDocument;

  beforeEach(async () => {
    await users.deleteMany({});
    await Promise.all([sessions, categories].map((c) => c.deleteMany({})));
    await categories.insertOne(icons);
    admin = await addUser({ role: "admin" });
    buyer = await addUser({ name: "Buyer (one)" });
  });

  afterAll(dropTestDb);

  const apply = (changes = {}) =>
    call(buyer, "post", "/seller-applications", { ...form, ...changes });
  const review = (body: object) =>
    call(admin, "patch", `/seller-applications/${buyer._id}`, body);

  it("keeps buyers and sellers out of every admin route", async () => {
    const seller = await addUser({ role: "seller" });
    for (const user of [buyer, seller]) {
      const results = await Promise.all([
        call(user, "get", "/users"),
        call(user, "get", `/users/${admin._id}`),
        call(user, "patch", `/users/${user._id}/role`, { role: "admin" }),
        call(user, "patch", `/users/${admin._id}/status`, {
          status: "blocked",
        }),
        call(user, "get", "/seller-applications"),
        call(user, "patch", `/seller-applications/${user._id}`, {
          status: "approved",
        }),
      ]);
      expect(results.map((res) => res.status)).toEqual(Array(6).fill(403));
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
      category: "",
      portfolioUrl: "javascript:alert(1)",
      phone: "abc",
      acceptTerms: false,
    });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(
      ["acceptTerms", "category", "phone", "portfolioUrl", "storeName"],
    );
    const unknown = await apply({ category: "cars" });
    expect(unknown.status).toBe(400);
    expect(unknown.body.fields).toEqual({ category: "Choose a category." });
    expect((await load(buyer))?.sellerApplication).toBeUndefined();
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

  describe("a seller who is blocked or demoted", () => {
    let seller: UserDocument;
    let productId: ObjectId;

    beforeEach(async () => {
      await Promise.all([products, categories, orders].map((c) => c.deleteMany({})));
      await categories.insertMany([fonts, icons]);
      seller = await addUser({ role: "seller" });
      const own = { sellerId: seller._id, status: "approved" as const };
      productId = (await addProduct(own))._id;
      await addProduct({ status: "approved", name: "Someone else's" });
    });

    const change = (path: "role" | "status", value: string) =>
      call(admin, "patch", `/users/${seller._id}/${path}`, { [path]: value });

    /** Everything a buyer can do with the product: true, false, or "mixed". */
    async function isOnSale() {
      const [list, trending, page, wish, cart, checkout, stats] = await Promise.all([
        request(app).get("/api/products"),
        request(app).get("/api/products/trending"),
        request(app).get(`/api/products/${productId}`),
        call(buyer, "put", `/wishlist/${productId}`),
        call(buyer, "post", "/cart", { productId }),
        call(buyer, "post", "/orders/preview", { productId }),
        request(app).get("/api/stats/public"),
      ]);
      const found = [
        list.body.total === 2,
        trending.body.length === 2,
        page.status === 200,
        wish.status < 300,
        cart.status < 300,
        checkout.status === 200,
        stats.body.products === 2,
      ];
      return found.every(Boolean) || (found.some(Boolean) ? "mixed" : false);
    }

    it("has nothing on sale until they are back", async () => {
      expect(await isOnSale()).toBe(true);
      await change("status", "blocked");
      expect(await isOnSale()).toBe(false);
      await change("status", "active");
      expect(await isOnSale()).toBe(true);
      await change("role", "buyer");
      expect(await isOnSale()).toBe(false);
      // Unblocking someone who isn't a seller any more changes nothing.
      await change("status", "blocked");
      await change("status", "active");
      expect(await isOnSale()).toBe(false);
      await change("role", "seller");
      expect(await isOnSale()).toBe(true);
    });

    it("leaves buyers their downloads", async () => {
      const bought = await products.findOne({ _id: productId });
      const order = await addOrder(buyer, [bought!]);
      await change("status", "blocked");
      const path = `/orders/me/${order._id}/items/${productId}/download`;
      expect((await call(buyer, "post", path)).status).toBe(200);
    });

    it("sells again after a new application is approved", async () => {
      await change("role", "buyer");
      await call(seller, "post", "/seller-applications", form);
      await call(admin, "patch", `/seller-applications/${seller._id}`, { status: "approved" });
      expect(await isOnSale()).toBe(true);
    });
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

  it("shows an admin one user's details", async () => {
    const seller = await addUser({ role: "seller", phone: "+1 202 555 0100", bio: "Fonts." });
    const { body } = await call(admin, "get", `/users/${seller._id}`);
    expect(body).toMatchObject({
      email: seller.email,
      phone: "+1 202 555 0100",
      bio: "Fonts.",
      applicationStatus: null,
      purchases: 0,
      reviews: 0,
      products: 0,
    });
    expect(body).not.toHaveProperty("cart");
    expect((await call(admin, "get", "/users/0123456789abcdef01234567")).status).toBe(404);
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

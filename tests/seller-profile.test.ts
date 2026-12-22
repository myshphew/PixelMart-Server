import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct, fonts } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { categories, dropTestDb, orders, products, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

const input = { name: "Mira", image: "", phone: "+880 1700 000000", bio: "New bio" };

describe.skipIf(!testUri)("a seller's profile", () => {
  let seller: UserDocument;

  beforeEach(async () => {
    await Promise.all([users, products, orders, categories].map((c) => c.deleteMany({})));
    await categories.insertOne(fonts);
    seller = await addUser({
      role: "seller",
      bio: "Old buyer bio",
      sellerProfile: { storeName: "Old Store", description: "Old store bio" },
    });
  });

  afterAll(dropTestDb);

  const save = (user: UserDocument, changes: object = {}) =>
    call(user, "patch", "/users/me", { ...input, ...changes });
  const publicPage = async () =>
    (await request(app).get(`/api/sellers/${seller._id}`)).body;

  it("shows the store name and bio buyers see", async () => {
    expect((await call(seller, "get", "/users/me")).body).toMatchObject({
      storeName: "Old Store",
      bio: "Old store bio",
    });
  });

  it("renames the store everywhere but in past orders", async () => {
    const own = await addProduct({ sellerId: seller._id, sellerName: "Old Store", status: "approved" });
    const other = await addProduct({ sellerName: "Other Store" });
    const order = await addOrder(await addUser(), [own]);

    const res = await save(seller, { storeName: " New Store " });
    expect(res.body).toMatchObject({ name: "Mira", storeName: "New Store", bio: "New bio" });
    expect(await publicPage()).toMatchObject({ name: "New Store", bio: "New bio" });
    expect((await products.findOne({ _id: own._id }))?.sellerName).toBe("New Store");
    expect((await products.findOne({ _id: other._id }))?.sellerName).toBe("Other Store");
    expect((await orders.findOne({ _id: order._id }))?.items[0]?.sellerName).toBe("Old Store");
    expect(JSON.stringify(await publicPage())).not.toContain("1700");
  });

  it("clears the bio, and keeps the store name when it isn't sent", async () => {
    expect((await save(seller, { bio: "" })).body).toMatchObject({ bio: null, storeName: "Old Store" });
    expect((await publicPage()).bio).toBe("");
  });

  it("refuses bad store names, and ignores them from buyers", async () => {
    for (const storeName of ["", "x", "x".repeat(51)]) {
      const res = await save(seller, { storeName });
      expect(res.status).toBe(400);
      expect(Object.keys(res.body.fields)).toEqual(["storeName"]);
    }
    const buyer = await addUser();
    expect((await save(buyer, { storeName: "Sneaky" })).body.storeName).toBeNull();
    expect((await users.findOne({ _id: buyer._id }))?.sellerProfile).toBeUndefined();
  });
});

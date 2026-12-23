import { ObjectId } from "mongodb";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { createIndexes } from "../src/config/indexes.js";
import { addProduct, fonts, icons } from "./addProduct.js";
import { addUser } from "./asUser.js";
import {
  categories,
  dropTestDb,
  products,
  reviews,
  testUri,
  users,
} from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

const get = (path: string) => request(app).get(`/api${path}`);

const addReview = (productId: ObjectId, rating: number, buyerId = new ObjectId()) =>
  reviews.insertOne({
    _id: new ObjectId(),
    productId,
    buyerId,
    rating,
    comment: `${rating} stars`,
    removedAt: null,
    removalReason: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

describe.skipIf(!testUri)("public routes", () => {
  beforeAll(createIndexes);

  beforeEach(async () => {
    await Promise.all(
      [users, products, categories, reviews].map((c) => c.deleteMany({})),
    );
    await categories.insertMany([fonts, icons]);
  });

  afterAll(dropTestDb);

  it("counts approved products and active accounts", async () => {
    await Promise.all([
      addUser({ role: "seller" }),
      addUser({ role: "seller", status: "blocked" }),
      addUser(),
      addUser(),
      addUser({ role: "admin" }),
      ...(["approved", "pending", "rejected", "archived"] as const).map(
        (status) => addProduct({ status }),
      ),
    ]);
    const res = await get("/stats/public");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ products: 1, sellers: 1, buyers: 2 });
  });

  it("lists the categories in use", async () => {
    await categories.updateOne({ slug: "icons" }, { $set: { isActive: false } });
    const res = await get("/categories");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ name: "Fonts", slug: "fonts" }]);
  });

  it("only shows approved products, and never the file key", async () => {
    const shown = await addProduct({ status: "approved" });
    const hidden = await addProduct();
    const list = await get("/products");
    expect(list.body).toMatchObject({ total: 1, items: [{ id: shown._id.toHexString() }] });
    const one = await get(`/products/${shown._id}`);
    expect(one.body.category).toEqual({ name: "Fonts", slug: "fonts" });
    expect(list.text + one.text).not.toMatch(/fileKey|secret/);
    expect((await get(`/products/${hidden._id}`)).status).toBe(404);
    expect((await get(`/products/${hidden._id}/reviews`)).status).toBe(404);
    expect((await get("/products/admin")).status).toBe(401);
  });

  it("filters, sorts and searches", async () => {
    const add = (name: string, changes: object) =>
      addProduct({ name, status: "approved", ...changes });
    await add("Cheap serif", { finalPrice: 500, fileType: "otf", totalSales: 1 });
    await add("Dear serif", { finalPrice: 9000, ratingAverage: 4.5, totalSales: 9 });
    await add("Weather set", { finalPrice: 1500, categoryId: icons._id, tags: ["rain"] });
    const names = async (query: string) =>
      (await get(`/products?${query}`)).body.items.map((p: { name: string }) => p.name);

    expect(await names("sort=price-asc")).toEqual(["Cheap serif", "Weather set", "Dear serif"]);
    expect(await names("sort=best-selling&limit=1")).toEqual(["Dear serif"]);
    expect(await names("minPrice=5&maxPrice=15&sort=price-desc")).toEqual(["Weather set", "Cheap serif"]);
    expect(await names("rating=4")).toEqual(["Dear serif"]);
    expect(await names("fileType=otf")).toEqual(["Cheap serif"]);
    expect(await names("category=icons")).toEqual(["Weather set"]);
    expect(await names("category=nope")).toEqual([]);
    expect(await names("search=SERIF dear")).toEqual(["Dear serif"]);
    expect(await names("search=rain")).toEqual(["Weather set"]);
    expect(await names("search=.*")).toEqual([]);
    // Category names, alone and with other words.
    expect(await names("search=icon")).toEqual(["Weather set"]);
    expect((await names("search=fonts")).sort()).toEqual(["Cheap serif", "Dear serif"]);
    expect(await names("search=cheap font")).toEqual(["Cheap serif"]);
    // Parts of words, characters that mean something, and words we don't have.
    expect(await names("search=weath")).toEqual(["Weather set"]);
    expect(await names('search="dear"')).toEqual(["Dear serif"]);
    expect(await names("search=-dear serif")).toEqual([]);
    expect(await names("search=serif rain")).toEqual([]);
    expect(await names("search=serif&fileType=otf")).toEqual(["Cheap serif"]);
    // A page past the end shows the last one.
    expect((await get("/products?page=99&limit=2")).body).toMatchObject({ page: 2, totalPages: 2 });
  });

  it("shows a seller's totals, but no email or phone", async () => {
    const seller = await addUser({
      role: "seller",
      phone: "+1 202 555 0100",
      sellerProfile: { storeName: "Type Co.", description: "Fonts" },
    });
    const sellerId = seller._id;
    await addProduct({ sellerId, status: "approved", ratingAverage: 5, ratingCount: 1 });
    await addProduct({ sellerId, status: "approved", ratingAverage: 3, ratingCount: 3 });
    await addProduct({ sellerId });
    const res = await get(`/sellers/${sellerId}`);
    expect(res.body).toEqual({
      id: sellerId.toHexString(),
      name: "Type Co.",
      photo: null,
      productCount: 2,
      bio: "Fonts",
      ratingAverage: 3.5,
      ratingCount: 4,
    });
    expect((await get("/sellers/featured")).body).toHaveLength(1);
    expect((await get(`/products?seller=${sellerId}`)).body.total).toBe(2);
    await users.updateOne({ _id: sellerId }, { $set: { status: "blocked" } });
    expect((await get(`/sellers/${sellerId}`)).status).toBe(404);
    expect((await get("/sellers/featured")).body).toEqual([]);
  });

  it("sums up reviews and leaves out removed ones", async () => {
    const buyer = await addUser({ name: "Rana" });
    const product = await addProduct({ status: "approved" });
    await addReview(product._id, 5, buyer._id);
    await addReview(product._id, 2);
    await addReview(product._id, 1);
    await reviews.updateOne({ rating: 1 }, { $set: { removedAt: new Date() } });
    const { body } = await get(`/products/${product._id}/reviews`);
    expect(body).toMatchObject({ total: 2, average: 3.5, ratingCounts: { 1: 0, 2: 1, 5: 1 } });
    const latest = (await get("/reviews/latest")).body;
    expect(latest.map((r: { reviewerName: string }) => r.reviewerName).sort()).toEqual([
      "PixelMart buyer",
      "Rana",
    ]);
  });
});

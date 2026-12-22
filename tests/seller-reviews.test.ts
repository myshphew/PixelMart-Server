import { ObjectId } from "mongodb";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addProduct } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { dropTestDb, products, reviews, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

describe.skipIf(!testUri)("a seller's reviews", () => {
  let seller: UserDocument;
  let buyer: UserDocument;
  let serif: ObjectId;
  let icons: ObjectId;
  let other: ObjectId;

  const review = (productId: ObjectId, rating: number, isRemoved = false) =>
    reviews.insertOne({
      _id: new ObjectId(),
      productId,
      buyerId: buyer._id,
      rating,
      comment: `${rating} stars`,
      removedAt: isRemoved ? new Date() : null,
      removalReason: isRemoved ? "Spam" : null,
      createdAt: new Date(2026, 0, rating),
      updatedAt: new Date(),
    });

  beforeEach(async () => {
    await Promise.all([users, products, reviews].map((c) => c.deleteMany({})));
    seller = await addUser({ role: "seller" });
    buyer = await addUser({ name: "Bo" });
    const own = { sellerId: seller._id, ratingCount: 1 };
    serif = (await addProduct({ ...own, name: "Serif" }))._id;
    icons = (await addProduct({ ...own, name: "Icons", status: "archived" }))._id;
    const unrated = await addProduct({ sellerId: seller._id, name: "New", ratingCount: 0 });
    other = (await addProduct({ name: "Other", ratingCount: 1 }))._id;
    await review(serif, 5);
    await review(icons, 2);
    await review(unrated._id, 1, true);
    await review(other, 4);
  });

  afterAll(dropTestDb);

  const get = async (path = "") =>
    (await call(seller, "get", `/reviews/seller${path}`)).body;

  it("lists reviews of the seller's own products, newest first", async () => {
    const body = await get();
    expect(body.total).toBe(2);
    expect(body.items).toMatchObject([
      { rating: 5, reviewerName: "Bo", product: { name: "Serif" } },
      { rating: 2, reviewerName: "Bo", product: { name: "Icons" } },
    ]);
    expect(JSON.stringify(body)).not.toContain(buyer.email);
    expect(JSON.stringify(body)).not.toContain(buyer._id.toHexString());
  });

  it("filters by product and rating", async () => {
    expect((await get(`?productId=${icons}`)).items).toMatchObject([{ rating: 2 }]);
    expect((await get("?rating=5")).items).toMatchObject([{ rating: 5 }]);
    expect((await get(`?productId=${icons}&rating=5`)).total).toBe(0);
    expect((await get(`?productId=${other}`)).total).toBe(0);
    for (const query of ["?rating=6", "?rating=x", "?productId=x"]) {
      expect((await call(seller, "get", `/reviews/seller${query}`)).status).toBe(400);
    }
    expect((await get("/products")).map((p: { name: string }) => p.name)).toEqual(["Icons", "Serif"]);
  });

  it("is for sellers only", async () => {
    for (const role of ["buyer", "admin"] as const) {
      const user = await addUser({ role });
      for (const path of ["/reviews/seller", "/reviews/seller/products"]) {
        expect((await call(user, "get", path)).status).toBe(403);
      }
    }
  });
});

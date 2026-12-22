import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { dropTestDb, orders, products, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

describe.skipIf(!testUri)("a seller's overview", () => {
  let seller: UserDocument;

  beforeEach(async () => {
    await Promise.all([users, products, orders].map((c) => c.deleteMany({})));
    seller = await addUser({ role: "seller" });
  });

  afterAll(dropTestDb);

  const get = async () => (await call(seller, "get", "/stats/seller")).body;

  it("counts the seller's own products, sales, earnings and ratings", async () => {
    const sellerId = seller._id;
    const buyer = await addUser();
    const serif = await addProduct({ sellerId, name: "Serif", status: "approved", ratingAverage: 5, ratingCount: 1 });
    const icons = await addProduct({ sellerId, name: "Icons", status: "archived", finalPrice: 1000, ratingAverage: 3, ratingCount: 3 });
    await addProduct({ sellerId, status: "pending" });
    await addProduct({ sellerId, status: "rejected" });
    const other = await addProduct({ status: "approved", ratingAverage: 1, ratingCount: 9 });
    await addOrder(buyer, [icons, other]);
    await addOrder(buyer, [icons]);
    await addOrder(buyer, [serif], { paidAt: new Date("2020-01-01") });
    await addOrder(buyer, [serif], { paymentStatus: "pending", paidAt: null });
    await products.updateOne({ _id: icons._id }, { $set: { name: "New Icons" } });

    const body = await get();
    expect(body).toMatchObject({
      products: 4,
      approvedProducts: 1,
      pendingProducts: 1,
      rejectedProducts: 1,
      sales: 3,
      net: 900 + 900 + 2880,
      ratingAverage: 3.5,
      ratingCount: 4,
    });
    expect(body.monthly).toHaveLength(12);
    expect(body.monthly.at(-1)).toMatchObject({ sales: 2, net: 1800 });
    expect(body.bestSellers).toEqual([
      { id: icons._id.toHexString(), name: "New Icons", sales: 2, net: 1800 },
      { id: serif._id.toHexString(), name: "Serif", sales: 1, net: 2880 },
    ]);
    // The same money as on the Earnings page.
    expect((await call(seller, "get", "/earnings/me")).body.net).toBe(body.net);
  });

  it("is all zeros for a new seller, and for sellers only", async () => {
    expect(await get()).toMatchObject({ products: 0, sales: 0, net: 0, ratingAverage: 0, bestSellers: [] });
    for (const role of ["buyer", "admin"] as const) {
      expect((await call(await addUser({ role }), "get", "/stats/seller")).status).toBe(403);
    }
  });
});

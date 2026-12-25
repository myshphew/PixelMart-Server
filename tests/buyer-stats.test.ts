import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { dropTestDb, orders, products, reviews, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

describe.skipIf(!testUri)("buyer overview", () => {
  let buyer: UserDocument;

  beforeEach(async () => {
    await Promise.all([users, products, orders, reviews].map((c) => c.deleteMany({})));
    buyer = await addUser();
  });

  afterAll(dropTestDb);

  const stats = async () => (await call(buyer, "get", "/stats/buyer")).body;

  it("starts empty", async () => {
    expect(await stats()).toEqual({
      purchases: 0,
      spent: 0,
      products: 0,
      toDownload: 0,
      reviews: 0,
      recentOrders: [],
      recentDownloads: [],
    });
  });

  it("adds up only this buyer's paid orders", async () => {
    const [a, b, c] = await Promise.all(
      ["A", "B", "C"].map((name) => addProduct({ name, status: "approved" })),
    );
    const first = await addOrder(buyer, [a!, b!]);
    await addOrder(buyer, [c!], { paymentStatus: "failed", paidAt: null });
    await addOrder(await addUser(), [c!]);
    await call(buyer, "post", "/reviews", {
      productId: a!._id,
      rating: 4,
      comment: "Ten letters or more",
    });

    const body = await stats();
    expect(body).toMatchObject({
      purchases: 1,
      spent: first.total,
      products: 2,
      toDownload: 2,
      reviews: 1,
    });
    // Unpaid ones are listed, so the buyer sees what happened to them.
    expect(body.recentOrders).toHaveLength(2);
    expect(body.recentOrders[1].thumbnail).toBe(a!.thumbnail);
  });

  it("lists each downloaded product once, latest first", async () => {
    const [a, b, c] = await Promise.all(
      ["A", "B", "C"].map((name) => addProduct({ name, status: "approved" })),
    );
    const order = await addOrder(buyer, [a!, b!, c!]);
    await orders.updateOne(
      { _id: order._id },
      {
        $set: {
          "items.0.downloads": [new Date("2026-01-01"), new Date("2026-03-01")],
          "items.1.downloads": [new Date("2026-02-01")],
        },
      },
    );
    const { recentDownloads, toDownload } = await stats();
    expect(toDownload).toBe(1);
    expect(recentDownloads).toEqual([
      {
        orderId: order._id.toHexString(),
        productId: a!._id.toHexString(),
        name: "A",
        thumbnail: a!.thumbnail,
        downloadedAt: "2026-03-01T00:00:00.000Z",
      },
      expect.objectContaining({ name: "B" }),
    ]);
  });

  it("is for buyers only", async () => {
    const seller = await addUser({ role: "seller" });
    expect((await call(seller, "get", "/stats/buyer")).status).toBe(403);
  });
});

import { ObjectId } from "mongodb";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { createIndexes } from "../src/config/indexes.js";
import type { ProductDocument } from "../src/modules/products/product.types.js";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { dropTestDb, orders, products, reviews, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

describe.skipIf(!testUri)("admin reviews", () => {
  let admin: UserDocument;
  let product: ProductDocument;

  // One review per product and buyer.
  beforeAll(createIndexes);

  beforeEach(async () => {
    await Promise.all([users, products, orders, reviews].map((c) => c.deleteMany({})));
    admin = await addUser({ role: "admin" });
    product = await addProduct({ name: "Serif", status: "approved" });
  });

  afterAll(dropTestDb);

  /** Written through the API, so the product's rating is real. */
  async function write(rating: number) {
    const buyer = await addUser({ name: `Buyer ${rating}` });
    await addOrder(buyer, [product]);
    const input = { productId: product._id, rating, comment: "Ten letters or more" };
    const { body } = await call(buyer, "post", "/reviews", input);
    return { buyer, id: body.id as string };
  }

  const get = async (query = "") =>
    (await call(admin, "get", `/reviews${query}`)).body;
  const remove = (id: string | ObjectId, body: object = { reason: "Spam" }) =>
    call(admin, "delete", `/reviews/${id}/moderate`, body);
  const rating = async () => {
    const found = await products.findOne({ _id: product._id });
    return [found?.ratingAverage, found?.ratingCount];
  };

  it("lists and filters every review", async () => {
    await write(5);
    const { id } = await write(1);
    await remove(id);
    const all = await get();
    expect(all.items).toMatchObject([
      { rating: 1, removalReason: "Spam", productName: "Serif" },
      { rating: 5, removalReason: null, reviewer: { name: "Buyer 5" } },
    ]);
    expect((await get("?status=published")).items).toMatchObject([{ rating: 5 }]);
    expect((await get("?status=removed")).items).toMatchObject([{ rating: 1 }]);
    expect((await get("?rating=5&status=removed")).total).toBe(0);
    expect((await call(admin, "get", "/reviews?status=x")).status).toBe(400);
  });

  it("removes one with a reason, and updates the product's rating", async () => {
    await write(5);
    const { id, buyer } = await write(1);
    expect(await rating()).toEqual([3, 2]);

    expect((await remove(id, {})).status).toBe(400);
    expect((await remove(id, { reason: " " })).status).toBe(400);
    expect(await rating()).toEqual([3, 2]);

    const statuses = await Promise.all([remove(id), remove(id)]);
    expect(statuses.map(({ status }) => status).sort()).toEqual([204, 409]);
    expect(await rating()).toEqual([5, 1]);
    const shown = await request(app).get(`/api/products/${product._id}/reviews`);
    expect(shown.body.total).toBe(1);
    // The writer is told why, and can't post it again.
    expect((await call(buyer, "get", "/reviews/me")).body.items[0].removalReason).toBe("Spam");
    const again = { productId: product._id, rating: 1, comment: "Ten letters or more" };
    expect((await call(buyer, "post", "/reviews", again)).status).toBe(409);
    expect((await remove(new ObjectId())).status).toBe(404);
  });

  it("keeps everyone else out", async () => {
    const { id, buyer } = await write(5);
    for (const user of [buyer, await addUser({ role: "seller" })]) {
      expect((await call(user, "get", "/reviews")).status).toBe(403);
      expect((await call(user, "delete", `/reviews/${id}/moderate`, { reason: "x" })).status).toBe(403);
    }
    expect(await rating()).toEqual([5, 1]);
  });
});

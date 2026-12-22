import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createIndexes } from "../src/config/indexes.js";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct, fonts } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import {
  categories,
  dropTestDb,
  orders,
  products,
  reviews,
  testUri,
  users,
} from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));
vi.mock("../src/config/storage.js", () => ({
  createDownloadUrl: async (key: string, name: string) =>
    `https://files.test/${key}?as=${name}`,
}));

describe.skipIf(!testUri)("review routes", () => {
  let buyer: UserDocument;

  beforeAll(createIndexes);

  beforeEach(async () => {
    await Promise.all(
      [users, products, categories, orders, reviews].map((c) => c.deleteMany({})),
    );
    await categories.insertOne(fonts);
    buyer = await addUser();
  });

  afterAll(dropTestDb);

  describe("reviews", () => {
    const review = { rating: 4, comment: "Clear layers and good names." };
    const rating = async (_id: unknown) => {
      const product = await products.findOne({ _id: _id as never });
      return [product?.ratingAverage, product?.ratingCount];
    };

    it("needs a paid order, and allows one per product", async () => {
      const { _id } = await addProduct();
      const post = () => call(buyer, "post", "/reviews", { ...review, productId: _id });
      expect((await post()).status).toBe(403);
      await addOrder(buyer, [{ ...(await products.findOne({ _id }))! }], { paymentStatus: "pending" });
      expect((await post()).status).toBe(403);
      await orders.updateMany({}, { $set: { paymentStatus: "paid" } });
      expect((await call(buyer, "get", "/reviews/eligible")).body).toHaveLength(1);

      const both = await Promise.all([post(), post()]);
      expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(await rating(_id)).toEqual([4, 1]);
      expect((await call(buyer, "get", "/reviews/eligible")).body).toEqual([]);
      expect((await call(buyer, "get", "/reviews/me")).body.items).toHaveLength(1);
      const state = await call(buyer, "get", `/products/${_id}/buyer-state`);
      expect(state.body).toMatchObject({ review, orderId: expect.any(String) });
    });

    it("keeps the product's rating right when buyers review at once", async () => {
      const product = await addProduct();
      const buyers = await Promise.all([addUser(), addUser(), addUser()]);
      await Promise.all(buyers.map((user) => addOrder(user, [product])));
      const made = await Promise.all(
        buyers.map((user, i) =>
          call(user, "post", "/reviews", { ...review, rating: i + 3, productId: product._id }),
        ),
      );
      expect(await rating(product._id)).toEqual([4, 3]);

      const path = `/reviews/${made[0]?.body.id}`;
      expect((await call(buyers[1]!, "patch", path, review)).status).toBe(404);
      expect((await call(buyers[1]!, "delete", path)).status).toBe(404);
      await call(buyers[0]!, "patch", path, { ...review, rating: 1 });
      expect((await rating(product._id))[0]).toBeCloseTo(10 / 3);
      expect((await call(buyers[0]!, "delete", path)).status).toBe(204);
      expect(await rating(product._id)).toEqual([4.5, 2]);
    });

    it("checks the input, and keeps reviews an admin removed", async () => {
      const product = await addProduct();
      await addOrder(buyer, [product]);
      for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { comment: "Short" }]) {
        const body = { ...review, productId: product._id, ...bad };
        expect((await call(buyer, "post", "/reviews", body)).status).toBe(400);
      }
      const made = await call(buyer, "post", "/reviews", { ...review, productId: product._id });
      await reviews.updateMany({}, { $set: { removedAt: new Date(), removalReason: "Spam" } });
      expect((await call(buyer, "delete", `/reviews/${made.body.id}`)).status).toBe(404);
      const { body } = await call(buyer, "get", "/reviews/me");
      expect(body.items[0].removalReason).toBe("Spam");
    });
  });
});

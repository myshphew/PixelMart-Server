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

describe.skipIf(!testUri)("buyer routes", () => {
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

  describe("wishlist", () => {
    const names = async () =>
      (await call(buyer, "get", "/wishlist")).body.map((p: { name: string }) => p.name);

    it("adds once, lists newest first, and removes", async () => {
      const a = await addProduct({ name: "A", status: "approved" });
      const b = await addProduct({ name: "B", status: "approved" });
      for (const { _id } of [a, b, a]) {
        expect((await call(buyer, "put", `/wishlist/${_id}`)).status).toBe(204);
      }
      expect(await names()).toEqual(["B", "A"]);
      const state = `/products/${a._id}/buyer-state`;
      expect((await call(buyer, "get", state)).body).toMatchObject({ isInWishlist: true });
      await call(buyer, "delete", `/wishlist/${a._id}`);
      expect((await call(buyer, "get", state)).body).toMatchObject({ isInWishlist: false });
      expect(await names()).toEqual(["B"]);
    });

    it("refuses products that aren't for sale, and hides ones that left", async () => {
      const pending = await addProduct();
      expect((await call(buyer, "put", `/wishlist/${pending._id}`)).status).toBe(404);
      const { _id } = await addProduct({ status: "approved" });
      await call(buyer, "put", `/wishlist/${_id}`);
      await products.updateOne({ _id }, { $set: { status: "archived" } });
      expect(await names()).toEqual([]);
    });

    it("is for buyers only", async () => {
      for (const role of ["seller", "admin"] as const) {
        expect((await call(await addUser({ role }), "get", "/wishlist")).status).toBe(403);
      }
    });
  });

  describe("purchases", () => {
    it("lists only the user's own orders, newest first", async () => {
      const product = await addProduct({ status: "approved" });
      const old = await addOrder(buyer, [product], { createdAt: new Date(0) });
      const recent = await addOrder(buyer, [product], { paymentStatus: "pending" });
      await addOrder(await addUser(), [product]);
      const { body } = await call(buyer, "get", "/orders/me");
      expect(body.total).toBe(2);
      expect(body.items.map((o: { id: string }) => o.id)).toEqual(
        [recent, old].map(({ _id }) => _id.toHexString()),
      );
    });

    it("hides someone else's order, and commission from everyone", async () => {
      const order = await addOrder(buyer, [await addProduct()]);
      const path = `/orders/me/${order._id}`;
      const mine = await call(buyer, "get", path);
      expect(mine.body).toMatchObject({ total: 3200, transactionId: "pi_test" });
      expect(mine.text).not.toMatch(/commission|sellerNet|fileKey/);
      expect((await call(await addUser(), "get", path)).status).toBe(404);
    });

    it("gives paid buyers a link and records it, in any product status", async () => {
      const product = await addProduct({ status: "archived" });
      const order = await addOrder(buyer, [await addProduct(), product]);
      const path = `/orders/me/${order._id}/items/${product._id}/download`;
      const res = await call(buyer, "post", path);
      expect(res.body.url).toContain("secret/key.zip");
      const saved = await orders.findOne({ _id: order._id });
      expect(saved?.items.map(({ downloads }) => downloads.length)).toEqual([0, 1]);

      // Still theirs after becoming a seller.
      await users.updateOne({ _id: buyer._id }, { $set: { role: "seller" } });
      expect((await call(buyer, "post", path)).status).toBe(200);
    });

    it("refuses a download that isn't paid for, isn't theirs or isn't in the order", async () => {
      const product = await addProduct();
      const paid = await addOrder(buyer, [product]);
      const download = (user: UserDocument, orderId: unknown, productId: unknown) =>
        call(user, "post", `/orders/me/${orderId}/items/${productId}/download`);
      for (const paymentStatus of ["pending", "failed"] as const) {
        const unpaid = await addOrder(buyer, [product], { paymentStatus });
        expect((await download(buyer, unpaid._id, product._id)).status).toBe(404);
      }
      const other = await addProduct();
      expect((await download(buyer, paid._id, other._id)).status).toBe(404);
      expect((await download(await addUser(), paid._id, product._id)).status).toBe(404);
    });
  });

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

  describe("cart", () => {
    it("adds each product once and totals the prices", async () => {
      const a = await addProduct({ status: "approved", regularPrice: 4800, finalPrice: 3600 });
      const b = await addProduct({ status: "approved" });
      for (const { _id } of [a, b, b]) {
        expect((await call(buyer, "post", "/cart", { productId: _id })).status).toBe(204);
      }
      const { body } = await call(buyer, "get", "/cart");
      expect(body.items).toHaveLength(2);
      expect(body).toMatchObject({ subtotal: 8000, discount: 1200, total: 6800 });
      await call(buyer, "delete", `/cart/${a._id}`);
      expect((await call(buyer, "get", "/cart")).body.total).toBe(3200);
    });

    it("refuses owned, own and unavailable products", async () => {
      const add = async (_id: unknown) =>
        (await call(buyer, "post", "/cart", { productId: _id })).status;
      const owned = await addProduct({ status: "approved" });
      await addOrder(buyer, [owned]);
      expect(await add(owned._id)).toBe(409);
      expect(await add((await addProduct({ status: "approved", sellerId: buyer._id }))._id)).toBe(409);
      expect(await add((await addProduct())._id)).toBe(404);
    });
  });
});

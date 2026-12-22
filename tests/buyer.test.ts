import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addProduct, fonts } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { categories, dropTestDb, products, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

describe.skipIf(!testUri)("buyer routes", () => {
  let buyer: UserDocument;

  beforeEach(async () => {
    await Promise.all([users, products, categories].map((c) => c.deleteMany({})));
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
});

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { dropTestDb, orders, products, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

describe.skipIf(!testUri)("sales", () => {
  let seller: UserDocument;
  let buyer: UserDocument;

  beforeEach(async () => {
    await Promise.all([users, products, orders].map((c) => c.deleteMany({})));
    seller = await addUser({ role: "seller" });
    buyer = await addUser();
  });

  afterAll(dropTestDb);

  const own = (name: string, finalPrice: number) =>
    addProduct({ name, finalPrice, sellerId: seller._id, status: "approved" });
  const get = async (query = "") =>
    (await call(seller, "get", `/sales/me${query}`)).body;

  it("lists only the seller's own items in paid orders, newest first", async () => {
    const [serif, icons] = [await own("Serif", 3605), await own("Icons", 1000)];
    const other = await addProduct({ name: "Someone else's" });
    await addOrder(buyer, [serif, other], { paidAt: new Date("2026-01-01") });
    await addOrder(buyer, [icons], { paidAt: new Date("2026-02-01") });
    await addOrder(buyer, [serif], { paymentStatus: "pending", paidAt: null });
    await addOrder(buyer, [serif], { paymentStatus: "failed", paidAt: null });
    await addOrder(buyer, [other]);

    const body = await get();
    expect(body.total).toBe(2);
    expect(body.items).toMatchObject([
      { productName: "Icons", quantity: 1, gross: 1000, commission: 100, net: 900 },
      { productName: "Serif", quantity: 1, gross: 3605, commission: 361, net: 3244 },
    ]);
  });

  it("counts two products in one order as two sales, and pages through them", async () => {
    await addOrder(buyer, [await own("A", 1000), await own("B", 2000)]);
    const names = [];
    for (const page of [1, 2]) {
      const body = await get(`?limit=1&page=${page}`);
      expect(body).toMatchObject({ total: 2, totalPages: 2, page });
      names.push(body.items[0].productName);
    }
    expect(names.sort()).toEqual(["A", "B"]);
    expect(await get("?page=3&limit=1")).toMatchObject({ total: 2, items: [] });
  });

  it("doesn't say who bought it", async () => {
    await addOrder(buyer, [await own("A", 1000)]);
    const text = JSON.stringify(await get());
    for (const secret of [buyer._id.toHexString(), buyer.email, "pi_test"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("is for sellers only", async () => {
    for (const role of ["buyer", "admin"] as const) {
      expect((await call(await addUser({ role }), "get", "/sales/me")).status).toBe(403);
    }
  });
});

import { ObjectId } from "mongodb";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { dropTestDb, orders, products, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

describe.skipIf(!testUri)("admin orders", () => {
  let admin: UserDocument;
  let mira: UserDocument;

  beforeEach(async () => {
    await Promise.all([users, products, orders].map((c) => c.deleteMany({})));
    admin = await addUser({ role: "admin" });
    mira = await addUser({ name: "Mira", email: "mira+shop@example.com" });
  });

  afterAll(dropTestDb);

  const get = async (path = "") =>
    (await call(admin, "get", `/orders${path}`)).body;

  it("lists everyone's orders and finds them by ID, email and status", async () => {
    const product = await addProduct({ name: "Serif" });
    const first = await addOrder(mira, [product], { createdAt: new Date("2026-01-01") });
    const second = await addOrder(await addUser(), [product], { paymentStatus: "failed", paidAt: null });
    const id = first._id.toHexString();
    const idsFor = async (query: string) =>
      (await get(query)).items.map((order: { id: string }) => order.id);

    const all = await get();
    expect(all.items.map((o: { id: string }) => o.id)).toEqual([second._id.toHexString(), id]);
    expect(all.items[1]).toMatchObject({
      buyer: { name: "Mira", email: mira.email },
      productNames: ["Serif"],
      total: 3200,
      paymentStatus: "paid",
    });
    expect(await idsFor(`?search=${id}`)).toEqual([id]);
    expect(await idsFor(`?search=${encodeURIComponent(`#${id.slice(-8).toUpperCase()}`)}`)).toEqual([id]);
    expect(await idsFor(`?search=${encodeURIComponent("MIRA+shop")}`)).toEqual([id]);
    expect(await idsFor("?search=.*")).toEqual([]);
    expect(await idsFor("?status=failed")).toEqual([second._id.toHexString()]);
    expect(await idsFor("?status=failed&search=mira")).toEqual([]);
    expect((await call(admin, "get", "/orders?status=x")).status).toBe(400);
  });

  it("shows how one order is split, but not the file key", async () => {
    const order = await addOrder(mira, [await addProduct({ finalPrice: 1000 })]);
    await users.deleteOne({ _id: mira._id });
    const body = await get(`/${order._id}`);
    expect(body).toMatchObject({
      buyer: { name: "Deleted user", email: null },
      items: [{ price: 1000, commission: 100, sellerNet: 900, downloadCount: 0 }],
      transactionId: "pi_test",
    });
    expect(JSON.stringify(body)).not.toContain("secret/key");
    expect((await call(admin, "get", `/orders/${new ObjectId()}`)).status).toBe(404);
    expect((await call(admin, "get", "/orders/nope")).status).toBe(400);
  });

  it("keeps everyone else out", async () => {
    const order = await addOrder(mira, [await addProduct()]);
    for (const user of [mira, await addUser({ role: "seller" })]) {
      for (const path of ["/orders", `/orders/${order._id}`]) {
        expect((await call(user, "get", path)).status).toBe(403);
      }
    }
  });
});

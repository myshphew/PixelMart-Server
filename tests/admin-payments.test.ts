import { ObjectId } from "mongodb";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { dropTestDb, orders, payments, products, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

describe.skipIf(!testUri)("admin payments", () => {
  let admin: UserDocument;
  let buyer: UserDocument;

  beforeEach(async () => {
    await Promise.all([users, products, orders, payments].map((c) => c.deleteMany({})));
    admin = await addUser({ role: "admin" });
    buyer = await addUser({ name: "Mira" });
  });

  afterAll(dropTestDb);

  async function addPayment(transactionId: string, day: number, eventId: string | null = "evt_1") {
    const order = await addOrder(buyer, [await addProduct()], { transactionId });
    const _id = new ObjectId();
    await payments.insertOne({
      _id,
      orderId: order._id,
      buyerId: buyer._id,
      gateway: "stripe",
      transactionId,
      amount: order.total,
      currency: "usd",
      status: "paid",
      validatedAt: new Date(2026, 0, day),
      details: { eventId, sessionId: "cs_test_1" },
    });
    return { id: _id.toHexString(), orderId: order._id.toHexString() };
  }

  const get = async (path = "") =>
    (await call(admin, "get", `/payments${path}`)).body;

  it("lists payments, newest first, and finds them by transaction ID", async () => {
    await addPayment("pi_Old", 1);
    const { orderId } = await addPayment("pi_New", 2);
    const all = await get();
    expect(all.total).toBe(2);
    expect(all.items[0]).toMatchObject({
      transactionId: "pi_New",
      orderId,
      buyer: { name: "Mira", email: buyer.email },
      gateway: "stripe",
      amount: 3200,
      status: "paid",
    });
    expect((await get("?search=pi_old")).items).toHaveLength(1);
    expect((await get("?search=.*")).total).toBe(0);
  });

  it("filters by status, and leaves failed payments out of the revenue", async () => {
    await addPayment("pi_paid", 1);
    const failed = await addPayment("cs_failed", 2);
    await payments.updateOne({ _id: new ObjectId(failed.id) }, { $set: { status: "failed" } });
    expect((await get("?status=failed")).items).toMatchObject([{ id: failed.id, status: "failed" }]);
    expect((await get("?status=paid")).items).toMatchObject([{ transactionId: "pi_paid" }]);
    expect((await call(admin, "get", "/payments?status=nope")).status).toBe(400);
    expect((await call(admin, "get", "/stats/admin")).body.revenue).toBe(3200);
  });

  it("shows what was checked", async () => {
    const { id, orderId } = await addPayment("pi_1", 1, null);
    expect(await get(`/${id}`)).toMatchObject({
      amount: 3200,
      orderTotal: 3200,
      currency: "usd",
      sessionId: "cs_test_1",
      eventId: null,
    });
    await orders.deleteOne({ _id: new ObjectId(orderId) });
    expect((await get(`/${id}`)).orderTotal).toBeNull();
    expect((await call(admin, "get", `/payments/${new ObjectId()}`)).status).toBe(404);
  });

  it("adds up confirmed payments on the overview", async () => {
    await addPayment("pi_old", 1);
    const now = await addPayment("pi_now", 1);
    await payments.updateOne({ _id: new ObjectId(now.id) }, { $set: { validatedAt: new Date() } });
    await payments.updateOne({ transactionId: "pi_old" }, { $set: { validatedAt: new Date("2020-01-01") } });
    const unpaid = { paymentStatus: "pending", paidAt: null } as const;
    await addOrder(buyer, [await addProduct()], unpaid);

    const { body } = await call(admin, "get", "/stats/admin");
    expect(body).toMatchObject({ orders: 3, revenue: 6400 });
    expect(body.monthlySales).toHaveLength(12);
    expect(body.monthlySales.at(-1)).toMatchObject({ count: 1, revenue: 3200 });
    expect(body.monthlySales[0]).toMatchObject({ count: 0, revenue: 0 });
  });

  it("keeps everyone else out", async () => {
    const { id } = await addPayment("pi_1", 1);
    for (const user of [buyer, await addUser({ role: "seller" })]) {
      for (const path of ["/payments", `/payments/${id}`]) {
        expect((await call(user, "get", path)).status).toBe(403);
      }
    }
  });
});

import { ObjectId } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createIndexes } from "../src/config/indexes.js";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { dropTestDb, orders, payouts, products, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

const daysAgo = (days: number) => ({
  paidAt: new Date(Date.now() - days * 86_400_000),
});

describe.skipIf(!testUri)("payouts", () => {
  let admin: UserDocument;
  let seller: UserDocument;

  beforeAll(createIndexes);

  beforeEach(async () => {
    await Promise.all([users, products, orders, payouts].map((c) => c.deleteMany({})));
    admin = await addUser({ role: "admin" });
    seller = await addUser({
      role: "seller",
      sellerProfile: { storeName: "Type Co.", description: "" },
    });
    // The seller keeps 9000 of each.
    const buyer = await addUser();
    const own = await addProduct({ finalPrice: 10_000, sellerId: seller._id });
    await addOrder(buyer, [own], daysAgo(20));
    await addOrder(buyer, [own], daysAgo(13));
    await addOrder(buyer, [own], { ...daysAgo(20), paymentStatus: "failed" });
  });

  afterAll(dropTestDb);

  const balance = async () =>
    (await call(seller, "get", "/payouts/me/balance")).body;
  const pay = (amount: unknown, reference = "TRX-1", sellerId = seller._id) =>
    call(admin, "post", "/payouts", { sellerId, amount, reference });

  it("holds earnings for 14 days, then pays them out once", async () => {
    expect(await balance()).toEqual({
      available: 9000,
      onHold: 9000,
      paidOut: 0,
      holdDays: 14,
    });
    expect((await pay(9001)).status).toBe(409);
    expect((await pay(4000)).status).toBe(201);
    expect((await pay(4000)).status).toBe(409); // The same reference again.
    expect(await balance()).toMatchObject({ available: 5000, onHold: 9000, paidOut: 4000 });

    const { body } = await call(seller, "get", "/payouts/me");
    expect(body).toMatchObject({ total: 1, items: [{ amount: 4000, reference: "TRX-1" }] });
    expect(body.items[0]).not.toHaveProperty("recordedBy");
  });

  it("never pays more than is owed when two are recorded at once", async () => {
    const answers = await Promise.all([pay(9000, "TRX-A"), pay(9000, "TRX-B")]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await balance()).toMatchObject({ available: 0, paidOut: 9000 });
  });

  it("checks what is sent", async () => {
    for (const amount of [0, -5, 1.5, "10", undefined]) {
      expect((await pay(amount)).status).toBe(400);
    }
    expect((await pay(100, " ")).status).toBe(400);
    expect((await pay(100, "TRX-9", new ObjectId())).status).toBe(404);
    expect(await payouts.countDocuments()).toBe(0);
  });

  it("lists what every seller is owed, blocked ones too", async () => {
    const other = await addUser({ role: "seller", name: "New" });
    const recent = await addProduct({ finalPrice: 1000, sellerId: other._id });
    await addOrder(await addUser(), [recent], daysAgo(1));
    await users.updateOne({ _id: seller._id }, { $set: { status: "blocked" } });
    await pay(2000);

    const all = (await call(admin, "get", "/payouts/balances")).body;
    expect(all).toMatchObject({
      total: 2,
      items: [
        { name: "Type Co.", email: seller.email, available: 7000, onHold: 9000, paidOut: 2000 },
        { name: "New", available: 0, onHold: 900, paidOut: 0 },
      ],
    });
    expect((await call(admin, "get", "/payouts/balances?status=ready")).body.total).toBe(1);
    expect((await call(admin, "get", "/payouts")).body.items).toMatchObject([
      { amount: 2000, seller: { name: "Type Co.", email: seller.email } },
    ]);
  });

  it("keeps everyone else out", async () => {
    const buyer = await addUser();
    for (const user of [buyer, seller]) {
      expect((await call(user, "get", "/payouts")).status).toBe(403);
      expect((await call(user, "get", "/payouts/balances")).status).toBe(403);
      const body = { sellerId: seller._id, amount: 100, reference: "TRX-1" };
      expect((await call(user, "post", "/payouts", body)).status).toBe(403);
    }
    expect((await call(buyer, "get", "/payouts/me")).status).toBe(403);
    expect((await call(admin, "get", "/payouts/me/balance")).status).toBe(403);
  });
});

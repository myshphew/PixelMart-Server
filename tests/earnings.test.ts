import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { lastMonths } from "../src/utils/months.js";
import { addOrder } from "./addOrder.js";
import { addProduct } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { dropTestDb, orders, products, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

describe.skipIf(!testUri)("earnings", () => {
  let seller: UserDocument;

  beforeEach(async () => {
    await Promise.all([users, products, orders].map((c) => c.deleteMany({})));
    seller = await addUser({ role: "seller" });
  });

  afterAll(dropTestDb);

  const get = async (path = "") =>
    (await call(seller, "get", `/earnings/me${path}`)).body;

  it("adds up only the seller's own paid items, per month", async () => {
    const buyer = await addUser();
    const own = await addProduct({ finalPrice: 3605, sellerId: seller._id });
    const other = await addProduct({ finalPrice: 9000 });
    const months = lastMonths(12);
    const [last, now] = [months[10]!, months[11]!];
    const on = (month: string) => ({ paidAt: new Date(`${month}-01T00:00:00Z`) });
    await addOrder(buyer, [own, other], on(now));
    await addOrder(buyer, [own], on(now));
    await addOrder(buyer, [own], on(last));
    await addOrder(buyer, [own], on("2020-01"));
    await addOrder(buyer, [own], { paymentStatus: "pending", paidAt: null });

    const totals = await get();
    // The totals cover everything, the chart only the last 12 months.
    expect(totals).toMatchObject({ gross: 14420, commission: 1444, net: 12976 });
    expect(totals.monthlyNet).toHaveLength(12);
    expect(totals.monthlyNet.slice(-3).map((m: { net: number }) => m.net)).toEqual([0, 3244, 6488]);

    const history = await get("/history?limit=2");
    expect(history).toMatchObject({ total: 3, totalPages: 2 });
    expect(history.items).toEqual([
      { month: now, sales: 2, gross: 7210, commission: 722, net: 6488 },
      { month: last, sales: 1, gross: 3605, commission: 361, net: 3244 },
    ]);
    expect((await get("/history?limit=2&page=2")).items[0].month).toBe("2020-01");
  });

  it("is all zeros before the first sale", async () => {
    expect(await get()).toMatchObject({ gross: 0, commission: 0, net: 0 });
    expect(await get("/history")).toMatchObject({ total: 0, items: [] });
  });

  it("is for sellers only", async () => {
    for (const role of ["buyer", "admin"] as const) {
      const user = await addUser({ role });
      for (const path of ["/earnings/me", "/earnings/me/history"]) {
        expect((await call(user, "get", path)).status).toBe(403);
      }
    }
  });
});

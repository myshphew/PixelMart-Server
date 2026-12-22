import { ObjectId } from "mongodb";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import type { ProductDocument } from "../src/modules/products/product.types.js";
import { addUser } from "./asUser.js";
import { dropTestDb, products, testUri } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

describe.skipIf(!testUri)("public routes", () => {
  afterAll(dropTestDb);

  it("counts approved products and active accounts, without logging in", async () => {
    await Promise.all([
      addUser({ role: "seller" }),
      addUser({ role: "seller", status: "blocked" }),
      addUser(),
      addUser(),
      addUser({ role: "admin" }),
      products.insertMany(
        (["approved", "pending", "rejected", "archived"] as const).map(
          (status) => ({ _id: new ObjectId(), status }) as ProductDocument,
        ),
      ),
    ]);
    const res = await request(app).get("/api/stats/public");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ products: 1, sellers: 1, buyers: 2 });
  });
});

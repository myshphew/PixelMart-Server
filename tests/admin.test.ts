import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductDocument } from "../src/modules/products/product.types.js";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addProduct, fonts, icons } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { categories, dropTestDb, products, testUri, users } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));
vi.mock("../src/config/supabase.js", () => ({ storage: null }));

const load = ({ _id }: ProductDocument) => products.findOne({ _id });

describe.skipIf(!testUri)("admin", () => {
  let admin: UserDocument;

  beforeEach(async () => {
    await Promise.all([
      users.deleteMany({}),
      products.deleteMany({}),
      categories.deleteMany({}),
    ]);
    await categories.insertMany([fonts, icons]);
    admin = await addUser({ role: "admin" });
  });

  afterAll(dropTestDb);

  const setStatus = (product: ProductDocument, body: object) =>
    call(admin, "patch", `/products/${product._id}/status`, {
      submittedAt: product.submittedAt,
      ...body,
    });

  it("keeps everyone else out", async () => {
    const product = await addProduct();
    for (const role of ["buyer", "seller"] as const) {
      const user = await addUser({ role });
      const results = await Promise.all([
        call(user, "get", "/products/admin"),
        call(user, "patch", `/products/${product._id}/status`, { status: "approved" }),
        call(user, "delete", `/products/${product._id}`),
        call(user, "get", "/stats/admin"),
      ]);
      // Sellers may delete, but another seller's product looks missing.
      const onDelete = role === "seller" ? 404 : 403;
      expect(results.map((res) => res.status)).toEqual([403, 403, onDelete, 403]);
    }
    expect((await load(product))?.status).toBe("pending");
  });

  it("lists products by status and search, without the file key", async () => {
    await addProduct();
    await addProduct({ name: "Roundabout", status: "approved", categoryId: icons._id });
    const pending = await call(admin, "get", "/products/admin?status=pending");
    expect(pending.body).toMatchObject({ total: 1, items: [{ category: "Fonts" }] });
    expect(pending.text).not.toMatch(/fileKey|secret/);
    const found = await call(admin, "get", "/products/admin?search=roundab");
    expect(found.body.items[0]).toMatchObject({ name: "Roundabout", category: "Icons" });
  });

  it("approves, archives and restores a product", async () => {
    const product = await addProduct();
    expect((await setStatus(product, { status: "archived" })).status).toBe(409);
    for (const status of ["approved", "archived", "approved"]) {
      expect((await setStatus(product, { status })).status).toBe(200);
      expect((await load(product))?.status).toBe(status);
    }
    expect((await setStatus(product, { status: "approved" })).status).toBe(409);
    expect((await setStatus(product, { status: "pending" })).status).toBe(400);
  });

  it("needs a reason to reject, and clears it on approval", async () => {
    const product = await addProduct();
    expect((await setStatus(product, { status: "rejected", reason: " " })).status).toBe(400);
    await setStatus(product, { status: "rejected", reason: "Blurry images" });
    expect((await load(product))?.rejectionReason).toBe("Blurry images");
    await setStatus(product, { status: "approved" });
    expect((await load(product))?.rejectionReason).toBeNull();
  });

  it("doesn't approve a version the admin hasn't seen", async () => {
    const product = await addProduct();
    const submittedAt = new Date(product.submittedAt.getTime() - 1000);
    const res = await setStatus(product, { status: "approved", submittedAt });
    expect(res.status).toBe(409);
    expect((await load(product))?.status).toBe("pending");
  });

  it("deletes only products without sales", async () => {
    const [unsold, sold] = [await addProduct(), await addProduct({ totalSales: 1 })];
    expect((await call(admin, "delete", `/products/${unsold._id}`)).status).toBe(204);
    expect((await call(admin, "delete", `/products/${sold._id}`)).status).toBe(409);
    expect((await call(admin, "delete", `/products/${unsold._id}`)).status).toBe(404);
    expect(await products.countDocuments()).toBe(1);
  });

  it("counts users, products and registrations", async () => {
    await addUser({ role: "seller" });
    await addUser({ createdAt: new Date("2020-01-01") });
    await addProduct();
    await addProduct({ status: "approved" });
    const { body } = await call(admin, "get", "/stats/admin");
    expect(body).toMatchObject({
      users: 3,
      buyers: 1,
      sellers: 1,
      products: 2,
      pendingProducts: 1,
      pendingApplications: 0,
      productsByCategory: [
        { category: "Fonts", count: 2 },
        { category: "Icons", count: 0 },
      ],
    });
    expect(body.registrations).toHaveLength(12);
    expect(body.registrations.at(-1)).toEqual({
      month: new Date().toISOString().slice(0, 7),
      count: 2,
    });
    expect(body.registrations[0].count).toBe(0);
  });

  it("lets people edit their profile, but not their role or email", async () => {
    const buyer = await addUser();
    const profile = { name: " New Name ", image: "", phone: "", bio: "Hello" };
    const res = await call(buyer, "patch", "/users/me", {
      ...profile,
      role: "admin",
      status: "active",
      email: "x@example.com",
    });
    expect(res.body).toMatchObject({
      name: "New Name",
      phone: null,
      bio: "Hello",
      role: "buyer",
      email: buyer.email,
    });
    const bad = await call(buyer, "patch", "/users/me", {
      ...profile,
      name: "",
      image: "javascript:alert(1)",
    });
    expect(Object.keys(bad.body.fields).sort()).toEqual(["image", "name"]);
  });
});

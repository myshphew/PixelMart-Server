import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductDocument } from "../src/modules/products/product.types.js";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct, fonts, icons } from "./addProduct.js";
import { addUser, call, tokenFor } from "./asUser.js";
import { app } from "../src/app.js";
import { categories, dropTestDb, orders, products, testUri, users } from "./testDb.js";

/** Stands in for Supabase Storage: file sizes by key. */
const stored = vi.hoisted(() => new Map<string, number>());

vi.mock("../src/config/db.js", () => import("./testDb.js"));
vi.mock("../src/config/supabase.js", () => ({
  storage: {
    from: (bucket: string) => ({
      createSignedUploadUrl: async (key: string) => ({
        data: { signedUrl: `https://files.test/${key}` },
      }),
      info: async (key: string) => ({ data: { size: stored.get(key) } }),
      upload: async (key: string, file: Buffer) => {
        stored.set(key, file.length);
        return { error: null };
      },
      remove: async (keys: string[]) => {
        for (const key of keys) stored.delete(key);
        return { error: null };
      },
      createSignedUrl: async (key: string) => ({
        data: { signedUrl: `https://files.test/${key}` },
      }),
      getPublicUrl: (key: string) => ({
        data: { publicUrl: `https://files.test/public/${bucket}/${key}` },
      }),
    }),
  },
}));

const imageUrl = `https://files.test/public/product-images/${"a".repeat(24)}/${randomUUID()}.png`;
const png = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(50)]);

describe.skipIf(!testUri)("seller products", () => {
  let seller: UserDocument;

  beforeEach(async () => {
    stored.clear();
    await Promise.all([users, products, categories, orders].map((c) => c.deleteMany({})));
    await categories.insertMany([fonts, icons]);
    seller = await addUser({
      role: "seller",
      sellerProfile: { storeName: "Type Co.", description: "" },
    });
  });

  afterAll(dropTestDb);

  const keyOf = (user: UserDocument, uploadId: string) =>
    `products/${user._id.toHexString()}/${uploadId}`;

  /** A file this seller has uploaded. */
  function addUpload(size = 2000, user = seller) {
    const uploadId = `${randomUUID()}.otf`;
    stored.set(keyOf(user, uploadId), size);
    return uploadId;
  }

  const input = (changes: object = {}) => ({
    name: "Halden Serif",
    category: "fonts",
    shortDescription: "A warm typeface for headlines.",
    description: "Six weights with italics, made for large sizes in print.",
    tags: ["serif", "Serif", " editorial "],
    software: ["Figma"],
    thumbnail: imageUrl,
    previewImages: [imageUrl],
    uploadId: addUpload(),
    regularPrice: 3200,
    discountPrice: 2400,
    ...changes,
  });
  const create = (changes: object = {}) =>
    call(seller, "post", "/products", input(changes));

  it("saves a pending product with the real file details", async () => {
    const res = await create({ status: "approved", sellerId: "x", totalSales: 9 });
    expect(res.status).toBe(201);
    expect(res.text).not.toContain("fileKey");
    expect(await products.findOne({})).toMatchObject({
      status: "pending",
      sellerId: seller._id,
      sellerName: "Type Co.",
      finalPrice: 2400,
      fileType: "otf",
      fileSize: 2000,
      totalSales: 0,
      tags: ["serif", "editorial"],
    });
  });

  it("refuses bad details and says which field", async () => {
    const cases: [object, string][] = [
      [{ discountPrice: 3200 }, "discountPrice"],
      [{ regularPrice: 50, discountPrice: null }, "regularPrice"],
      [{ regularPrice: 10.5, discountPrice: null }, "regularPrice"],
      [{ category: "nope" }, "category"],
      [{ previewImages: [] }, "previewImages"],
      [{ thumbnail: "https://evil.test/a.png" }, "thumbnail"],
      [{ thumbnail: imageUrl.replace("files.test", "evil.test") }, "thumbnail"],
      [{ thumbnail: `${imageUrl}?x=1` }, "thumbnail"],
      [{ uploadId: `${randomUUID()}.otf` }, "uploadId"],
      [{ uploadId: "../../other/file.otf" }, "uploadId"],
      [{ uploadId: addUpload(50_000_001) }, "uploadId"],
      [{ name: "" }, "name"],
    ];
    for (const [changes, field] of cases) {
      const res = await create(changes);
      expect([field, res.status]).toEqual([field, 400]);
      expect(res.body.fields).toHaveProperty([field]);
    }
    expect(await products.countDocuments()).toBe(0);
  });

  it("refuses another seller's file, and the same file twice", async () => {
    const other = await addUser({ role: "seller" });
    expect((await create({ uploadId: addUpload(2000, other) })).status).toBe(400);
    const uploadId = addUpload();
    expect((await create({ uploadId })).status).toBe(201);
    expect((await create({ uploadId })).status).toBe(409);
  });

  it("gives sellers an upload address for supported files only", async () => {
    const ask = (body: object) => call(seller, "post", "/uploads/product-file", body);
    const res = await ask({ fileType: "zip", fileSize: 5 });
    expect(res.body.uploadUrl).toBe(`https://files.test/${keyOf(seller, res.body.uploadId)}`);
    for (const bad of [
      { fileType: "exe", fileSize: 5 },
      { fileType: "zip", fileSize: 0 },
      { fileType: "zip", fileSize: 50_000_001 },
    ]) {
      expect((await ask(bad)).status).toBe(400);
    }
  });

  it("only accepts real images up to 4 MB", async () => {
    const token = await tokenFor(seller);
    const send = (image: Buffer) =>
      request(app)
        .post("/api/uploads/image")
        .auth(token, { type: "bearer" })
        .attach("image", image, { filename: "a.png", contentType: "image/png" });
    const sent = await send(png);
    expect(sent.status).toBe(201);
    expect(sent.body.url).toContain(`/${seller._id.toHexString()}/`);
    expect((await create({ thumbnail: sent.body.url })).status).toBe(201);
    expect((await send(Buffer.from("<svg onload=alert(1)>"))).status).toBe(400);
    const tooBig = Buffer.concat([png, Buffer.alloc(4_000_000)]);
    expect((await send(tooBig)).status).toBe(413);
    expect((await call(seller, "post", "/uploads/image")).status).toBe(400);
  });

  describe("own products", () => {
    /** A product exactly as the form would send it back. */
    async function addOwn(changes: Partial<ProductDocument> = {}) {
      const uploadId = addUpload();
      const { category: _, uploadId: __, ...details } = input();
      return addProduct({
        ...details,
        tags: ["serif"],
        fileKey: keyOf(seller, uploadId),
        fileType: "otf",
        finalPrice: 2400,
        sellerId: seller._id,
        status: "approved",
        ...changes,
      });
    }
    const load = ({ _id }: ProductDocument) => products.findOne({ _id });
    const update = ({ _id }: ProductDocument, changes: object = {}) =>
      call(seller, "patch", `/products/${_id}`, {
        ...input({ tags: ["serif"], uploadId: undefined }),
        ...changes,
      });

    it("lists only the seller's own, without the file key", async () => {
      const own = await addOwn({ status: "rejected", rejectionReason: "Blurry" });
      await addProduct();
      const list = await call(seller, "get", "/products/mine");
      expect(list.body).toMatchObject({
        total: 1,
        items: [{ category: "Fonts", status: "rejected", rejectionReason: "Blurry" }],
      });
      const one = await call(seller, "get", `/products/mine/${own._id}`);
      expect(one.body).toMatchObject({ category: { slug: "fonts" }, discountPrice: 2400 });
      expect(list.text + one.text).not.toMatch(/fileKey|products\//);
      const none = await call(seller, "get", "/products/mine?status=pending");
      expect(none.body.total).toBe(0);
    });

    it("hides other sellers' products", async () => {
      const other = await addProduct({ status: "approved" });
      const results = await Promise.all([
        call(seller, "get", `/products/mine/${other._id}`),
        update(other),
        call(seller, "delete", `/products/${other._id}`),
      ]);
      expect(results.map((res) => res.status)).toEqual([404, 404, 404]);
      expect(await load(other)).toMatchObject({ name: other.name, status: "approved" });
    });

    it("keeps a product on sale when only tags or software change", async () => {
      const own = await addOwn();
      const res = await update(own, { tags: ["new"], software: ["Sketch"] });
      expect(res.body.status).toBe("approved");
      expect(await load(own)).toMatchObject({ status: "approved", tags: ["new"] });
    });

    it("sends every other change for review", async () => {
      const changes = [
        { name: "Halden Sans" },
        { category: "icons" },
        { shortDescription: "A cool typeface for headlines." },
        { description: "Seven weights with italics, made for large sizes." },
        { thumbnail: imageUrl.replace("aaa", "bbb") },
        { previewImages: [imageUrl, imageUrl.replace("aaa", "bbb")] },
        { regularPrice: 3300 },
        { discountPrice: null },
        { uploadId: addUpload() },
      ];
      for (const change of changes) {
        const own = await addOwn();
        const res = await update(own, change);
        expect([change, res.body.status]).toEqual([change, "pending"]);
      }
      const rejected = await addOwn({ status: "rejected", rejectionReason: "Blurry" });
      await update(rejected);
      expect(await load(rejected)).toMatchObject({ status: "pending", rejectionReason: null });
    });

    it("gives buyers the old file until the new one is approved", async () => {
      const own = await addOwn();
      const buyer = await addUser();
      const order = await addOrder(buyer, [own]);
      const download = async () =>
        (await call(buyer, "post", `/orders/me/${order._id}/items/${own._id}/download`)).body.url;

      const uploads = [addUpload(), addUpload()];
      for (const uploadId of uploads) {
        expect((await update(own, { uploadId })).status).toBe(200);
        expect(await download()).toContain(own.fileKey);
      }
      // The first replacement was never released, so it is gone.
      expect(stored.has(keyOf(seller, uploads[0]!))).toBe(false);
      expect(stored.has(own.fileKey)).toBe(true);

      const admin = await addUser({ role: "admin" });
      const submittedAt = (await load(own))?.submittedAt;
      const approve = { status: "approved", submittedAt };
      expect((await call(admin, "patch", `/products/${own._id}/status`, approve)).status).toBe(200);
      expect(await download()).toContain(uploads[1]);
      expect(stored.has(own.fileKey)).toBe(false);
    });

    it("deletes unsold products with their file, and archives the rest", async () => {
      const buyer = await addUser();
      const [unsold, sold, paying] = [await addOwn(), await addOwn(), await addOwn()];
      await addOrder(buyer, [sold]);
      await addOrder(buyer, [paying], { paymentStatus: "pending", orderStatus: "pending" });
      const remove = async ({ _id }: ProductDocument) =>
        (await call(seller, "delete", `/products/${_id}`)).body.result;

      expect(await remove(unsold)).toBe("deleted");
      expect(await load(unsold)).toBeNull();
      expect(stored.has(unsold.fileKey)).toBe(false);
      for (const product of [sold, paying]) {
        expect(await remove(product)).toBe("archived");
        expect((await load(product))?.status).toBe("archived");
        expect(stored.has(product.fileKey)).toBe(true);
      }
    });
  });

  it("is for sellers only", async () => {
    for (const role of ["buyer", "admin"] as const) {
      const user = await addUser({ role });
      for (const path of ["/products", "/uploads/image", "/uploads/product-file"]) {
        expect((await call(user, "post", path, input())).status).toBe(403);
      }
    }
  });
});

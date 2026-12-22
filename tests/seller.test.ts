import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { fonts } from "./addProduct.js";
import { addUser, call, tokenFor } from "./asUser.js";
import { app } from "../src/app.js";
import { categories, dropTestDb, products, testUri, users } from "./testDb.js";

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
    await Promise.all([users, products, categories].map((c) => c.deleteMany({})));
    await categories.insertOne(fonts);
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

  it("is for sellers only", async () => {
    for (const role of ["buyer", "admin"] as const) {
      const user = await addUser({ role });
      for (const path of ["/products", "/uploads/image", "/uploads/product-file"]) {
        expect((await call(user, "post", path, input())).status).toBe(403);
      }
    }
  });
});

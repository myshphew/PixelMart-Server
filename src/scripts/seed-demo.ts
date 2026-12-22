/**
 * Fills the shop with made-up sellers and products, for trying things out.
 * Add or refresh them: npm run seed-demo
 * Take them out again: npm run seed-demo -- --remove
 *
 * Demo sellers have no password, so nobody can log in as them. Nothing else in
 * the database is touched. Don't use this on the live site.
 */
import { ObjectId } from "mongodb";
import { categories, mongoClient, products, users } from "../config/db.js";
import type { ProductDocument } from "../modules/products/product.types.js";
import { demoProducts, demoSellers } from "./demo-data.js";

/** Fixed IDs, so running this again updates the same documents. */
const sellerId = (index: number) =>
  new ObjectId(`de30a11e5000000000000${String(index + 1).padStart(3, "0")}`);
const productId = (index: number) =>
  new ObjectId(`de30b0d5000000000000${String(index + 1).padStart(4, "0")}`);

const sellerIds = demoSellers.map((_, index) => sellerId(index));
const productIds = demoProducts.map((_, index) => productId(index));

async function add() {
  const bySlug = new Map(
    (await categories.find().toArray()).map(({ slug, _id }) => [slug, _id]),
  );
  if (demoProducts.some(({ category }) => !bySlug.has(category))) {
    throw new Error("Run `npm run seed-categories` first.");
  }

  await users.bulkWrite(
    demoSellers.map(({ key, name, bio }, index) => ({
      updateOne: {
        filter: { _id: sellerIds[index] },
        update: {
          $set: {
            name,
            email: `${key}@demo.pixelmart.example`,
            image: `/sample/sellers/${key}.svg`,
            role: "seller" as const,
            status: "active" as const,
            sellerProfile: { storeName: name, description: bio },
          },
          $setOnInsert: { createdAt: new Date() },
        },
        upsert: true,
      },
    })),
  );

  await products.bulkWrite(
    demoProducts.map((product, index) => {
      const seller = demoSellers.findIndex(({ key }) => key === product.seller);
      const createdAt = new Date(product.createdAt);
      const details: Omit<
        ProductDocument,
        "_id" | "totalSales" | "ratingAverage" | "ratingCount"
      > = {
        name: product.name,
        shortDescription: product.summary,
        description: `${product.summary}\n\nThis is a demo product, so there is no real file behind it.`,
        categoryId: bySlug.get(product.category) as ObjectId,
        tags: product.tags,
        software: [],
        thumbnail: `/sample/${product.image}.svg`,
        previewImages: [1, 2].map(
          (n) => `/sample/previews/${product.image}-${n}.svg`,
        ),
        fileKey: `demo/${product.image}`,
        fileType: product.fileType,
        fileSize: product.price * 9_400,
        regularPrice: product.price,
        discountPrice: product.discountPrice ?? null,
        finalPrice: product.discountPrice ?? product.price,
        sellerId: sellerId(seller),
        sellerName: demoSellers[seller]?.name ?? "",
        status: "approved",
        rejectionReason: null,
        submittedAt: createdAt,
        createdAt,
        updatedAt: createdAt,
      };
      return {
        updateOne: {
          filter: { _id: productIds[index] },
          update: {
            $set: details,
            $setOnInsert: { totalSales: 0, ratingAverage: 0, ratingCount: 0 },
          },
          upsert: true,
        },
      };
    }),
  );
  console.log(
    `The shop has ${demoProducts.length} demo products from ${demoSellers.length} demo sellers.`,
  );
}

async function remove() {
  const [removedProducts, removedUsers] = await Promise.all([
    products.deleteMany({ _id: { $in: productIds } }),
    users.deleteMany({ _id: { $in: sellerIds } }),
  ]);
  console.log(
    `Removed ${removedProducts.deletedCount} demo products and ${removedUsers.deletedCount} demo sellers.`,
  );
}

try {
  await (process.argv.includes("--remove") ? remove() : add());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await mongoClient.close();
}

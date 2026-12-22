/** Adds any missing categories. Safe to run again: npm run seed-categories */
import { categories, mongoClient } from "../config/db.js";
import { CATEGORIES } from "../modules/categories/categories.js";

try {
  const { upsertedCount } = await categories.bulkWrite(
    CATEGORIES.map(({ name, slug }) => ({
      updateOne: {
        filter: { slug },
        update: { $setOnInsert: { name, slug, isActive: true } },
        upsert: true,
      },
    })),
  );
  console.log(`Added ${upsertedCount} of ${CATEGORIES.length} categories.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await mongoClient.close();
}

import { categories } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";

/** What products can be grouped by, in the order they were added. */
export async function listCategories() {
  const active = await categories.find({ isActive: true }).sort({ _id: 1 }).toArray();
  return active.map(({ name, slug }) => ({ name, slug }));
}

/** Refuses categories that don't exist or are no longer used. */
export async function findCategoryId(slug: string) {
  const category = await categories.findOne({ slug, isActive: true });
  if (category) return category._id;
  throw new ApiError(400, "Check the details and try again", {
    fields: { category: "Choose a category." },
  });
}

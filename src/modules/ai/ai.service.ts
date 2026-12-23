import { products } from "../../config/db.js";
import { onSale } from "../products/on-sale.js";
import type { ProductDocument } from "../products/product.types.js";
import { getCategories, toSummary } from "../products/shop.service.js";
import { askGemini } from "./ask-gemini.js";

const MAX_CANDIDATES = 30;
const MAX_MATCHES = 6;

/** Finds products for a need. Falls back to matching words without the AI. */
export async function recommend(need: string) {
  const [matches, names] = await Promise.all([findMatches(need), getCategories()]);
  const candidates = [...matches, ...(await findBestSellers(matches))];
  const picks =
    candidates.length > 0
      ? await askGemini(
          need,
          candidates.map((product) => ({
            name: product.name,
            category: toSummary(product, names).category.name,
            description: product.shortDescription,
            tags: product.tags,
            software: product.software,
            price: product.finalPrice / 100,
          })),
        )
      : [];

  if (!picks) {
    return {
      isAi: false,
      items: matches
        .slice(0, MAX_MATCHES)
        .map((product) => ({ product: toSummary(product, names), reason: null })),
    };
  }
  return {
    isAi: true,
    items: picks.map(({ index, reason }) => ({
      product: toSummary(candidates[index]!, names),
      reason,
    })),
  };
}

/** Products with any of the words, best match first. */
const findMatches = (need: string) =>
  products
    // Quotes and dashes mean something in a text search, so take them out.
    .find({ ...onSale, $text: { $search: need.replace(/["-]/g, " ") } })
    .sort({ score: { $meta: "textScore" }, _id: -1 })
    .limit(MAX_CANDIDATES)
    .toArray();

/** Fills up the list, as the AI may see a fit that the words don't show. */
async function findBestSellers(matches: ProductDocument[]) {
  const missing = MAX_CANDIDATES - matches.length;
  if (missing === 0) return [];
  return products
    .find({ ...onSale, _id: { $nin: matches.map(({ _id }) => _id) } })
    .sort({ totalSales: -1, createdAt: -1, _id: -1 })
    .limit(missing)
    .toArray();
}

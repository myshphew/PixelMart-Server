/** What everyone can see: approved products only. */
import { ObjectId, type Filter, type Sort } from "mongodb";
import { categories, products } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { onSale } from "./on-sale.js";
import type { ProductDocument } from "./product.types.js";
import type { ListProductsQuery } from "./product.validation.js";

const HIGHLIGHT_COUNT = 6;

const sorts: Record<ListProductsQuery["sort"], Sort> = {
  newest: { createdAt: -1, _id: -1 },
  "best-selling": { totalSales: -1, createdAt: -1, _id: -1 },
  "price-asc": { finalPrice: 1, _id: -1 },
  "price-desc": { finalPrice: -1, _id: -1 },
};

export async function listProducts(query: ListProductsQuery) {
  const names = await getCategories();
  const filter: Filter<ProductDocument> = { ...onSale };

  if (query.category) {
    const match = [...names].find(([, { slug }]) => slug === query.category);
    if (!match) return toPage([], 0, { ...query, page: 1 });
    filter.categoryId = new ObjectId(match[0]);
  }
  if (query.seller) filter.sellerId = query.seller;
  if (query.rating) filter.ratingAverage = { $gte: query.rating };
  if (query.fileType) filter.fileType = query.fileType;
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filter.finalPrice = {
      ...(query.minPrice !== undefined && { $gte: query.minPrice * 100 }),
      ...(query.maxPrice !== undefined && { $lte: query.maxPrice * 100 }),
    };
  }
  const words = query.search.split(/\s+/).filter(Boolean);
  let total = 0;
  // A word such as "font" means the whole category, which text search can't see.
  const hasCategory = words.some((word) => findCategoryIds(word, names).length > 0);
  if (words.length > 0 && !hasCategory) {
    // Fast, but only finds whole words. Quotes make every word required.
    const search = words.map((word) => `"${word.replaceAll('"', "")}"`).join(" ");
    filter.$text = { $search: search };
    total = await products.countDocuments(filter);
    if (total === 0) delete filter.$text;
  }
  if (words.length > 0 && total === 0) {
    filter.$and = words.map((word) => matchPart(word, findCategoryIds(word, names)));
  }
  total ||= await products.countDocuments(filter);
  const lastPage = Math.max(1, Math.ceil(total / query.limit));
  const page = { page: Math.min(query.page, lastPage), limit: query.limit };
  const found = await products
    .find(filter)
    .sort(sorts[query.sort])
    .skip(skipFor(page))
    .limit(page.limit)
    .toArray();
  return toPage(found.map((product) => toSummary(product, names)), total, page);
}

/** Categories with a word that starts like this one: "font" finds "Fonts". */
function findCategoryIds(word: string, names: Map<string, Category>) {
  const start = word.toLowerCase();
  return [...names]
    .filter(([, { name }]) =>
      name.toLowerCase().split(" ").some((part) => part.startsWith(start)),
    )
    .map(([id]) => new ObjectId(id));
}

/** Finds parts of words too, such as "templ". Slower: no index helps. */
function matchPart(word: string, categoryIds: ObjectId[]): Filter<ProductDocument> {
  const match = { $regex: escapeRegex(word), $options: "i" };
  return {
    $or: [
      { name: match },
      { tags: match },
      { software: match },
      { sellerName: match },
      { shortDescription: match },
      { description: match },
      { categoryId: { $in: categoryIds } },
    ],
  };
}

/** The best rated products, then the best selling. */
export const listFeatured = () =>
  listHighlights({ ratingAverage: -1, totalSales: -1, createdAt: -1 });

export const listTrending = () => listHighlights(sorts["best-selling"]);

async function listHighlights(sort: Sort) {
  const [found, names] = await Promise.all([
    products
      .find(onSale)
      .sort(sort)
      .limit(HIGHLIGHT_COUNT)
      .toArray(),
    getCategories(),
  ]);
  return found.map((product) => toSummary(product, names));
}

export async function getShopProduct(id: ObjectId) {
  const [product, names] = await Promise.all([
    products.findOne({ _id: id, ...onSale }),
    getCategories(),
  ]);
  if (!product) throw new ApiError(404, "Product not found");
  return {
    ...toSummary(product, names),
    previews: product.previewImages,
    shortDescription: product.shortDescription,
    description: product.description,
    tags: product.tags,
    fileType: product.fileType,
    fileSize: product.fileSize,
    updatedAt: product.updatedAt,
  };
}

type Category = { name: string; slug: string };

/** Every category by ID. */
export async function getCategories() {
  const all = await categories.find().toArray();
  return new Map<string, Category>(
    all.map(({ _id, name, slug }) => [_id.toHexString(), { name, slug }]),
  );
}

/** A product card. Listed one by one, so fileKey can't leak out. */
export function toSummary(
  product: ProductDocument,
  names: Map<string, Category>,
) {
  return {
    id: product._id.toHexString(),
    name: product.name,
    thumbnail: product.thumbnail,
    category: names.get(product.categoryId.toHexString()) ?? {
      name: "Other",
      slug: "other",
    },
    sellerId: product.sellerId.toHexString(),
    sellerName: product.sellerName,
    regularPrice: product.regularPrice,
    finalPrice: product.finalPrice,
    ratingAverage: product.ratingAverage,
    ratingCount: product.ratingCount,
  };
}

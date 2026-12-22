import type { ObjectId } from "mongodb";
import { products, reviews, users } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import type { ReviewDocument } from "./review.types.js";
import { onSale } from "../products/on-sale.js";

type PageQuery = { page: number; limit: number };

/** A page of a product's reviews, with how many gave each number of stars. */
export async function listProductReviews(productId: ObjectId, query: PageQuery) {
  if (!(await products.findOne({ _id: productId, ...onSale }))) {
    throw new ApiError(404, "Product not found");
  }

  const filter = { productId, removedAt: null };
  const [found, counts] = await Promise.all([
    reviews
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit)
      .toArray(),
    reviews
      .aggregate<{ _id: number; count: number }>([
        { $match: filter },
        { $group: { _id: "$rating", count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  const ratingCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0;
  let sum = 0;
  for (const { _id: rating, count } of counts) {
    ratingCounts[rating] = count;
    total += count;
    sum += rating * count;
  }

  const names = await getNames(found);
  return {
    ...toPage(
      found.map((review) => ({
        id: review._id.toHexString(),
        reviewerName: names.get(review.buyerId.toHexString()) ?? UNKNOWN_BUYER,
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt,
      })),
      total,
      query,
    ),
    average: total ? sum / total : 0,
    ratingCounts,
  };
}

const LATEST_COUNT = 4;

/** The newest reviews of products that are still in the shop. */
export async function listLatestReviews() {
  const found = await reviews
    .aggregate<ReviewDocument & { product: { name: string } }>([
      { $match: { removedAt: null } },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $lookup: {
          from: "products",
          localField: "productId",
          foreignField: "_id",
          pipeline: [
            { $match: onSale },
            { $project: { name: 1 } },
          ],
          as: "product",
        },
      },
      { $unwind: "$product" },
      { $limit: LATEST_COUNT },
    ])
    .toArray();

  const names = await getNames(found);
  return found.map((review) => ({
    id: review._id.toHexString(),
    reviewerName: names.get(review.buyerId.toHexString()) ?? UNKNOWN_BUYER,
    rating: review.rating,
    comment: review.comment,
    product: { id: review.productId.toHexString(), name: review.product.name },
  }));
}

/** For accounts that no longer exist. */
export const UNKNOWN_BUYER = "PixelMart buyer";

export async function getNames(found: ReviewDocument[]) {
  const buyers = await users
    .find({ _id: { $in: found.map(({ buyerId }) => buyerId) } })
    .toArray();
  return new Map(buyers.map(({ _id, name }) => [_id.toHexString(), name]));
}

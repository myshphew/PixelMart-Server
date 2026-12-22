/** Reviews of a seller's products. Sellers can read them, not change them. */
import type { ObjectId } from "mongodb";
import { products, reviews } from "../../config/db.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { getNames, UNKNOWN_BUYER } from "./review.service.js";
import type { SellerReviewsQuery } from "./review.validation.js";

export async function listSellerReviews(
  sellerId: ObjectId,
  { productId, rating, ...page }: SellerReviewsQuery,
) {
  // Another seller's product finds nothing.
  const own = await products
    .find({ sellerId, ...(productId && { _id: productId }) })
    .project<{ _id: ObjectId; name: string }>({ name: 1 })
    .toArray();
  const productNames = new Map(
    own.map(({ _id, name }) => [_id.toHexString(), name]),
  );

  const filter = {
    productId: { $in: own.map(({ _id }) => _id) },
    removedAt: null,
    ...(rating && { rating }),
  };
  const [found, total] = await Promise.all([
    reviews
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(page))
      .limit(page.limit)
      .toArray(),
    reviews.countDocuments(filter),
  ]);

  const buyerNames = await getNames(found);
  return toPage(
    found.map((review) => ({
      id: review._id.toHexString(),
      reviewerName:
        buyerNames.get(review.buyerId.toHexString()) ?? UNKNOWN_BUYER,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
      product: {
        id: review.productId.toHexString(),
        name: productNames.get(review.productId.toHexString()) ?? "",
      },
    })),
    total,
    page,
  );
}

/** The seller's products that have reviews, for the filter. */
export async function listReviewedProducts(sellerId: ObjectId) {
  const found = await products
    .find({ sellerId, ratingCount: { $gt: 0 } })
    .project<{ _id: ObjectId; name: string }>({ name: 1 })
    .sort({ name: 1 })
    .toArray();
  return found.map(({ _id, name }) => ({ id: _id.toHexString(), name }));
}

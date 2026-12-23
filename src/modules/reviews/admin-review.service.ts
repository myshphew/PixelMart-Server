/** Every review, for admins. They can remove one, but not change it. */
import type { Filter, ObjectId } from "mongodb";
import { products, reviews } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { inTransaction } from "../../utils/transaction.js";
import { findBuyers } from "../users/buyers.js";
import { updateRating } from "./my-review.service.js";
import type { ReviewDocument } from "./review.types.js";
import type { AdminReviewsQuery } from "./review.validation.js";

export async function listAdminReviews(query: AdminReviewsQuery) {
  const filter: Filter<ReviewDocument> = {};
  if (query.status === "published") filter.removedAt = null;
  if (query.status === "removed") filter.removedAt = { $ne: null };
  if (query.rating) filter.rating = query.rating;

  const [found, total] = await Promise.all([
    reviews
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit)
      .toArray(),
    reviews.countDocuments(filter),
  ]);
  const [reviewerOf, reviewed] = await Promise.all([
    findBuyers(found.map(({ buyerId }) => buyerId)),
    products
      .find({ _id: { $in: found.map(({ productId }) => productId) } })
      .project<{ _id: ObjectId; name: string }>({ name: 1 })
      .toArray(),
  ]);
  const productNames = new Map(
    reviewed.map(({ _id, name }) => [_id.toHexString(), name]),
  );

  return toPage(
    found.map((review) => ({
      id: review._id.toHexString(),
      reviewer: reviewerOf(review.buyerId),
      productName:
        productNames.get(review.productId.toHexString()) ?? "Deleted product",
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
      removalReason: review.removedAt ? (review.removalReason ?? "") : null,
    })),
    total,
    query,
  );
}

/** Hides it everywhere but from its writer, who sees the reason. */
export function moderateReview(id: ObjectId, reason: string) {
  return inTransaction(async (session) => {
    const review = await reviews.findOneAndUpdate(
      { _id: id, removedAt: null },
      { $set: { removedAt: new Date(), removalReason: reason } },
      { session },
    );
    if (review) {
      await updateRating(review.productId, session);
      return;
    }
    if (await reviews.findOne({ _id: id }, { session })) {
      throw new ApiError(409, "This review was already removed");
    }
    throw new ApiError(404, "Review not found");
  });
}

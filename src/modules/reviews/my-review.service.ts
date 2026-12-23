/** A buyer's own reviews. The buyer's ID is part of every query. */
import { MongoServerError, ObjectId, type ClientSession } from "mongodb";
import { mongoClient, orders, products, reviews } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import type { ReviewDocument } from "./review.types.js";
import type { NewReview, ReviewInput } from "./review.validation.js";

const DUPLICATE_KEY = 11000;

export async function listMyReviews(
  buyerId: ObjectId,
  query: { page: number; limit: number },
) {
  const filter = { buyerId };
  const [found, total] = await Promise.all([
    reviews
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit)
      .toArray(),
    reviews.countDocuments(filter),
  ]);
  const reviewed = await products
    .find({ _id: { $in: found.map(({ productId }) => productId) } })
    .toArray();
  const byId = new Map(reviewed.map((p) => [p._id.toHexString(), p]));

  return toPage(
    found.map((review) => {
      const product = byId.get(review.productId.toHexString());
      return {
        ...toOwnReview(review),
        createdAt: review.createdAt,
        removalReason: review.removedAt ? (review.removalReason ?? "") : null,
        product: {
          id: review.productId.toHexString(),
          name: product?.name ?? "Deleted product",
          thumbnail: product?.thumbnail ?? null,
        },
      };
    }),
    total,
    query,
  );
}

type EligibleItem = {
  _id: ObjectId;
  name: string;
  thumbnail: string;
  sellerName: string;
  purchasedAt: Date;
};

/** Products they paid for and haven't reviewed yet. */
export async function listEligible(buyerId: ObjectId) {
  const reviewed = await reviews.distinct("productId", { buyerId });
  const found = await orders
    .aggregate<EligibleItem>([
      { $match: { buyerId, paymentStatus: "paid" } },
      { $unwind: "$items" },
      { $match: { "items.productId": { $nin: reviewed } } },
      {
        $group: {
          _id: "$items.productId",
          name: { $first: "$items.name" },
          thumbnail: { $first: "$items.thumbnail" },
          sellerName: { $first: "$items.sellerName" },
          purchasedAt: { $min: "$paidAt" },
        },
      },
      { $sort: { purchasedAt: -1, _id: 1 } },
      { $limit: 100 },
    ])
    .toArray();
  return found.map(({ _id, ...item }) => ({ productId: _id.toHexString(), ...item }));
}

/** The buyer's visible reviews of these products, by product ID. */
export async function findOwnReviews(buyerId: ObjectId, productIds: ObjectId[]) {
  const found = await reviews
    .find({ buyerId, productId: { $in: productIds }, removedAt: null })
    .toArray();
  return new Map(
    found.map((review) => [review.productId.toHexString(), toOwnReview(review)]),
  );
}

export async function createReview(
  buyerId: ObjectId,
  { productId, rating, comment }: NewReview,
) {
  const purchase = await orders.findOne({
    buyerId,
    paymentStatus: "paid",
    "items.productId": productId,
  });
  if (!purchase) throw new ApiError(403, "Buy this product to review it");

  const now = new Date();
  const review: ReviewDocument = {
    _id: new ObjectId(),
    productId,
    buyerId,
    rating,
    comment,
    removedAt: null,
    removalReason: null,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await inTransaction(async (session) => {
      await reviews.insertOne(review, { session });
      await updateRating(productId, session);
    });
  } catch (error) {
    // The database allows one review per product and buyer.
    if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) {
      throw new ApiError(409, "You already reviewed this product");
    }
    throw error;
  }
  return toOwnReview(review);
}

export function updateReview(
  buyerId: ObjectId,
  id: ObjectId,
  { rating, comment }: ReviewInput,
) {
  return inTransaction(async (session) => {
    const review = await reviews.findOneAndUpdate(
      { _id: id, buyerId, removedAt: null },
      { $set: { rating, comment, updatedAt: new Date() } },
      { session, returnDocument: "after" },
    );
    if (!review) throw new ApiError(404, "Review not found");
    await updateRating(review.productId, session);
    return toOwnReview(review);
  });
}

/** One an admin removed stays, so it can't be deleted and written again. */
export function deleteReview(buyerId: ObjectId, id: ObjectId) {
  return inTransaction(async (session) => {
    const review = await reviews.findOneAndDelete(
      { _id: id, buyerId, removedAt: null },
      { session },
    );
    if (!review) throw new ApiError(404, "Review not found");
    await updateRating(review.productId, session);
  });
}

const toOwnReview = ({ _id, rating, comment }: ReviewDocument) => ({
  id: _id.toHexString(),
  rating,
  comment,
});

export const inTransaction = <T>(run: (session: ClientSession) => Promise<T>) =>
  mongoClient.withSession((session) =>
    session.withTransaction(() => run(session)),
  );

/**
 * Saves the average and count on the product. Two reviews at the same moment
 * both write to the product, so MongoDB runs the second one again.
 */
export async function updateRating(productId: ObjectId, session: ClientSession) {
  const [totals] = await reviews
    .aggregate<{ average: number; count: number }>(
      [
        { $match: { productId, removedAt: null } },
        {
          $group: {
            _id: null,
            average: { $avg: "$rating" },
            count: { $sum: 1 },
          },
        },
      ],
      { session },
    )
    .toArray();
  await products.updateOne(
    { _id: productId },
    {
      $set: {
        ratingAverage: totals?.average ?? 0,
        ratingCount: totals?.count ?? 0,
      },
    },
    { session },
  );
}

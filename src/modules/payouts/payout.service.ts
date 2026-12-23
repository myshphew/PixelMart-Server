/** Payouts are made by hand. This only records them: no money moves here. */
import { MongoServerError, ObjectId, type Filter } from "mongodb";
import { payouts, users } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { inTransaction } from "../../utils/transaction.js";
import { findSellers, getBalance } from "./balance.service.js";
import type { PayoutDocument } from "./payout.types.js";
import type { ListPayoutsQuery, NewPayout } from "./payout.validation.js";

const DUPLICATE_KEY = 11000;

export async function recordPayout(
  adminId: ObjectId,
  { sellerId, amount, reference }: NewPayout,
) {
  const payout: PayoutDocument = {
    _id: new ObjectId(),
    sellerId,
    amount,
    reference,
    recordedBy: adminId,
    paidAt: new Date(),
  };
  try {
    await inTransaction(async (session) => {
      // Two payouts at the same moment both write to the seller, so MongoDB
      // runs the second one again and it sees the first.
      const { matchedCount } = await users.updateOne(
        { _id: sellerId },
        { $inc: { payoutLock: 1 } },
        { session },
      );
      if (matchedCount === 0) throw new ApiError(404, "Seller not found");

      const { available } = await getBalance(sellerId, session);
      if (amount > available) {
        throw new ApiError(409, "That is more than this seller can be paid now");
      }
      await payouts.insertOne(payout, { session });
    });
  } catch (error) {
    // The database allows each reference once per seller.
    if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) {
      throw new ApiError(409, "A payout with this reference is already recorded");
    }
    throw error;
  }
  return toRow(payout);
}

export async function listSellerPayouts(
  sellerId: ObjectId,
  query: ListPayoutsQuery,
) {
  const { found, total } = await findPage({ sellerId }, query);
  return toPage(found.map(toRow), total, query);
}

export async function listPayouts(query: ListPayoutsQuery) {
  const { found, total } = await findPage({}, query);
  const sellerOf = await findSellers(found.map(({ sellerId }) => sellerId));
  return toPage(
    found.map((payout) => ({
      ...toRow(payout),
      seller: sellerOf(payout.sellerId),
    })),
    total,
    query,
  );
}

async function findPage(filter: Filter<PayoutDocument>, query: ListPayoutsQuery) {
  const [found, total] = await Promise.all([
    payouts
      .find(filter)
      .sort({ paidAt: -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit)
      .toArray(),
    payouts.countDocuments(filter),
  ]);
  return { found, total };
}

const toRow = ({ _id, amount, reference, paidAt }: PayoutDocument) => ({
  id: _id.toHexString(),
  amount,
  reference,
  paidAt,
});

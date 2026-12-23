/**
 * What PixelMart owes its sellers. Nothing is stored: it is always worked out
 * from paid orders and recorded payouts. Money is integer cents.
 */
import type { ClientSession, ObjectId } from "mongodb";
import { orders, payouts, users } from "../../config/db.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { salesOf } from "../sales/sales.service.js";
import { getStoreName } from "../users/user.service.js";
import type { ListBalancesQuery } from "./payout.validation.js";

/** Buyers can ask for a refund for 14 days, so earnings wait that long. */
export const HOLD_DAYS = 14;

/** Adds up `item.sellerNet`, and the part that no longer has to wait. */
const earned = () => ({
  net: { $sum: "$item.sellerNet" },
  released: {
    $sum: {
      $cond: [
        { $lte: ["$paidAt", new Date(Date.now() - HOLD_DAYS * 86_400_000)] },
        "$item.sellerNet",
        0,
      ],
    },
  },
});

type Earned = { net: number; released: number };

const toBalance = ({ net, released }: Earned, paidOut: number) => ({
  /** Can be paid now. */
  available: released - paidOut,
  onHold: net - released,
  paidOut,
});

export async function getBalance(sellerId: ObjectId, session?: ClientSession) {
  // One after the other: a transaction can't run two queries at once.
  const [totals] = await orders
    .aggregate<Earned>(
      [...salesOf(sellerId), { $group: { _id: null, ...earned() } }],
      { session },
    )
    .toArray();
  const [paid] = await payouts
    .aggregate<{ total: number }>(
      [
        { $match: { sellerId } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ],
      { session },
    )
    .toArray();
  return toBalance(totals ?? { net: 0, released: 0 }, paid?.total ?? 0);
}

type Row = Earned & { _id: ObjectId; paidOut: number };

/** Everyone who sold something, blocked and former sellers too. */
export async function listBalances(query: ListBalancesQuery) {
  const [result] = await orders
    .aggregate<{ rows: Row[]; count: { total: number }[] }>([
      { $match: { paymentStatus: "paid" } },
      { $project: { paidAt: 1, item: "$items" } },
      { $unwind: "$item" },
      { $group: { _id: "$item.sellerId", ...earned() } },
      {
        $lookup: {
          from: "payouts",
          localField: "_id",
          foreignField: "sellerId",
          as: "payouts",
        },
      },
      { $set: { paidOut: { $sum: "$payouts.amount" } } },
      { $set: { available: { $subtract: ["$released", "$paidOut"] } } },
      ...(query.status === "ready" ? [{ $match: { available: { $gt: 0 } } }] : []),
      { $sort: { available: -1, net: -1, _id: 1 } },
      {
        $facet: {
          rows: [
            { $skip: skipFor(query) },
            { $limit: query.limit },
            { $unset: "payouts" },
          ],
          count: [{ $count: "total" }],
        },
      },
    ])
    .toArray();
  const rows = result?.rows ?? [];
  const sellerOf = await findSellers(rows.map(({ _id }) => _id));
  return toPage(
    rows.map(({ _id, paidOut, ...totals }) => ({
      sellerId: _id.toHexString(),
      ...sellerOf(_id),
      ...toBalance(totals, paidOut),
    })),
    result?.count[0]?.total ?? 0,
    query,
  );
}

/** Looks sellers up once, then finds how to reach each one by ID. */
export async function findSellers(ids: ObjectId[]) {
  const found = await users.find({ _id: { $in: ids } }).toArray();
  const byId = new Map(found.map((user) => [user._id.toHexString(), user]));
  return (id: ObjectId) => {
    const user = byId.get(id.toHexString());
    return {
      name: user ? getStoreName(user) : "Deleted user",
      email: user?.email ?? null,
      phone: user?.phone ?? user?.sellerApplication?.phone ?? null,
    };
  };
}

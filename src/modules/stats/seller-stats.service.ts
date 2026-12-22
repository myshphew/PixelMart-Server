import type { ObjectId } from "mongodb";
import { orders, products } from "../../config/db.js";
import { findMonths, recentMonths } from "../earnings/earnings.service.js";
import type { ProductStatus } from "../products/product.types.js";
import { salesOf } from "../sales/sales.service.js";

const BEST_SELLERS = 5;

type StatusTotals = {
  _id: ProductStatus;
  count: number;
  ratingCount: number;
  ratingSum: number;
};

/** The seller's Overview. Sales and earnings come from paid orders. */
export async function getSellerStats(sellerId: ObjectId) {
  const [statuses, months, bestSellers] = await Promise.all([
    products
      .aggregate<StatusTotals>([
        { $match: { sellerId } },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            ratingCount: { $sum: "$ratingCount" },
            ratingSum: {
              $sum: { $multiply: ["$ratingAverage", "$ratingCount"] },
            },
          },
        },
      ])
      .toArray(),
    findMonths(sellerId),
    findBestSellers(sellerId),
  ]);

  const sum = (key: "count" | "ratingCount" | "ratingSum") =>
    statuses.reduce((total, status) => total + status[key], 0);
  const countOf = (status: ProductStatus) =>
    statuses.find(({ _id }) => _id === status)?.count ?? 0;
  const ratingCount = sum("ratingCount");

  return {
    products: sum("count"),
    approvedProducts: countOf("approved"),
    pendingProducts: countOf("pending"),
    rejectedProducts: countOf("rejected"),
    sales: months.reduce((total, { sales }) => total + sales, 0),
    net: months.reduce((total, { net }) => total + net, 0),
    ratingAverage: ratingCount ? sum("ratingSum") / ratingCount : 0,
    ratingCount,
    monthly: recentMonths(months),
    bestSellers,
  };
}

async function findBestSellers(sellerId: ObjectId) {
  const found = await orders
    .aggregate<{ _id: ObjectId; name: string; sales: number; net: number }>([
      ...salesOf(sellerId),
      {
        $group: {
          _id: "$item.productId",
          name: { $first: "$item.name" },
          sales: { $sum: 1 },
          net: { $sum: "$item.sellerNet" },
        },
      },
      { $sort: { sales: -1, net: -1, _id: 1 } },
      { $limit: BEST_SELLERS },
    ])
    .toArray();

  // Orders keep the name from when it was bought. Show today's.
  const current = await products
    .find({ _id: { $in: found.map(({ _id }) => _id) } })
    .project<{ _id: ObjectId; name: string }>({ name: 1 })
    .toArray();
  const names = new Map(current.map(({ _id, name }) => [_id.toHexString(), name]));
  return found.map(({ _id, name, sales, net }) => ({
    id: _id.toHexString(),
    name: names.get(_id.toHexString()) ?? name,
    sales,
    net,
  }));
}

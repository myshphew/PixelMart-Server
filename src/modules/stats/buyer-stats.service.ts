import type { ObjectId } from "mongodb";
import { orders, reviews } from "../../config/db.js";
import { listOrders } from "../orders/order.service.js";
import type { OrderItem } from "../orders/order.types.js";

const RECENT = 5;

/** The buyer's Overview. Totals only count orders they paid for. */
export async function getBuyerStats(buyerId: ObjectId) {
  // First, as it can find out that an open order was paid.
  const { items: recentOrders } = await listOrders(buyerId, {
    page: 1,
    limit: RECENT,
  });
  const paid = { buyerId, paymentStatus: "paid" } as const;

  const [[totals], bought, toDownload, reviewCount, recentDownloads] = await Promise.all([
    orders
      .aggregate<{ count: number; spent: number }>([
        { $match: paid },
        { $group: { _id: null, count: { $sum: 1 }, spent: { $sum: "$total" } } },
      ])
      .toArray(),
    orders.distinct("items.productId", paid),
    countNotDownloaded(paid),
    reviews.countDocuments({ buyerId }),
    findRecentDownloads(paid),
  ]);

  return {
    purchases: totals?.count ?? 0,
    spent: totals?.spent ?? 0,
    products: bought.length,
    toDownload,
    reviews: reviewCount,
    recentOrders,
    recentDownloads,
  };
}

/** Products they paid for and haven't downloaded from any of their orders. */
async function countNotDownloaded(paid: object) {
  const [found] = await orders
    .aggregate<{ count: number }>([
      { $match: paid },
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.productId",
          downloads: { $sum: { $size: "$items.downloads" } },
        },
      },
      { $match: { downloads: 0 } },
      { $count: "count" },
    ])
    .toArray();
  return found?.count ?? 0;
}

/** Each product once, by its latest download. */
async function findRecentDownloads(paid: object) {
  const found = await orders
    .aggregate<{ _id: ObjectId; item: OrderItem; downloadedAt: Date }>([
      { $match: paid },
      { $unwind: "$items" },
      { $match: { "items.downloads.0": { $exists: true } } },
      {
        $project: {
          item: "$items",
          downloadedAt: { $max: "$items.downloads" },
        },
      },
      { $sort: { downloadedAt: -1, "item.productId": 1 } },
      { $limit: RECENT },
    ])
    .toArray();

  return found.map(({ _id, item, downloadedAt }) => ({
    orderId: _id.toHexString(),
    productId: item.productId.toHexString(),
    name: item.name,
    thumbnail: item.thumbnail,
    downloadedAt,
  }));
}

/** What a seller earned. Money is integer cents, and months are in UTC. */
import type { ObjectId } from "mongodb";
import { orders } from "../../config/db.js";
import { lastMonths, monthOf } from "../../utils/months.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import type { ListOrdersQuery } from "../orders/order.validation.js";
import { salesOf } from "../sales/sales.service.js";

const MONTHS = 12;

type Month = {
  _id: string;
  sales: number;
  gross: number;
  commission: number;
  net: number;
};

/** One result per month with sales, newest first. */
export const findMonths = (sellerId: ObjectId) =>
  orders
    .aggregate<Month>([
      ...salesOf(sellerId),
      {
        $group: {
          _id: monthOf("$paidAt"),
          sales: { $sum: 1 },
          gross: { $sum: "$item.price" },
          commission: { $sum: "$item.commission" },
          net: { $sum: "$item.sellerNet" },
        },
      },
      { $sort: { _id: -1 } },
    ])
    .toArray();

/** The last 12 months, oldest first. Months without sales are 0, not missing. */
export const recentMonths = (found: Month[]) =>
  lastMonths(MONTHS).map((month) => {
    const totals = found.find(({ _id }) => _id === month);
    return { month, sales: totals?.sales ?? 0, net: totals?.net ?? 0 };
  });

export async function getEarnings(sellerId: ObjectId) {
  const found = await findMonths(sellerId);
  const sum = (key: "gross" | "commission" | "net") =>
    found.reduce((total, month) => total + month[key], 0);

  return {
    gross: sum("gross"),
    commission: sum("commission"),
    net: sum("net"),
    monthlyNet: recentMonths(found).map(({ month, net }) => ({ month, net })),
  };
}

export async function listEarnings(sellerId: ObjectId, query: ListOrdersQuery) {
  const found = await findMonths(sellerId);
  const skip = skipFor(query);
  return toPage(
    found
      .slice(skip, skip + query.limit)
      .map(({ _id, ...totals }) => ({ month: _id, ...totals })),
    found.length,
    query,
  );
}

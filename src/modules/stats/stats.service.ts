import { categories, products, users } from "../../config/db.js";
import { onSale } from "../products/on-sale.js";

const MONTHS = 12;

/** TODO: add orders, sales and revenue once checkout saves orders. */
export async function getAdminStats() {
  const months = lastMonths(MONTHS);
  const since = new Date(`${months[0]}-01T00:00:00Z`);

  const [roles, applications, statuses, perCategory, allCategories, perMonth] =
    await Promise.all([
      users.aggregate<Count>([countBy("$role")]).toArray(),
      users.countDocuments({ "sellerApplication.status": "pending" }),
      products.aggregate<Count>([countBy("$status")]).toArray(),
      products
        .aggregate<Count>([countBy({ $toString: "$categoryId" })])
        .toArray(),
      categories.find().sort({ name: 1 }).toArray(),
      users
        .aggregate<Count>([
          { $match: { createdAt: { $gte: since } } },
          countBy({ $dateToString: { date: "$createdAt", format: "%Y-%m" } }),
        ])
        .toArray(),
    ]);

  return {
    users: total(roles),
    buyers: countOf(roles, "buyer"),
    sellers: countOf(roles, "seller"),
    products: total(statuses),
    pendingProducts: countOf(statuses, "pending"),
    pendingApplications: applications,
    // Months without registrations are 0, not missing.
    registrations: months.map((month) => ({
      month,
      count: countOf(perMonth, month),
    })),
    productsByCategory: allCategories
      .map(({ _id, name }) => ({
        category: name,
        count: countOf(perCategory, _id.toHexString()),
      }))
      .sort((a, b) => b.count - a.count),
  };
}

/** Counts only, as anyone can read them. */
export async function getPublicStats() {
  const [approvedProducts, sellers, buyers] = await Promise.all([
    products.countDocuments(onSale),
    users.countDocuments({ role: "seller", status: "active" }),
    users.countDocuments({ role: "buyer", status: "active" }),
  ]);
  return { products: approvedProducts, sellers, buyers };
}

type Count = { _id: string; count: number };

const countBy = (_id: string | object) => ({
  $group: { _id, count: { $sum: 1 } },
});

const countOf = (counts: Count[], id: string) =>
  counts.find(({ _id }) => _id === id)?.count ?? 0;

const total = (counts: Count[]) =>
  counts.reduce((sum, { count }) => sum + count, 0);

/** The last months as "2026-12" in UTC, oldest first, with this one. */
function lastMonths(length: number) {
  const now = new Date();
  return Array.from({ length }, (_, index) =>
    new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (length - 1 - index)),
    )
      .toISOString()
      .slice(0, 7),
  );
}

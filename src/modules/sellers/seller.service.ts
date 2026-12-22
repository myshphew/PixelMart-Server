import { ObjectId } from "mongodb";
import { products, users } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { onSale } from "../products/on-sale.js";
import { getStoreName } from "../users/user.service.js";
import type { UserDocument } from "../users/user.types.js";

const FEATURED_COUNT = 6;

type Totals = {
  _id: ObjectId;
  productCount: number;
  ratingCount: number;
  ratingSum: number;
};

const totalsBySeller = {
  $group: {
    _id: "$sellerId",
    productCount: { $sum: 1 },
    ratingCount: { $sum: "$ratingCount" },
    ratingSum: { $sum: { $multiply: ["$ratingAverage", "$ratingCount"] } },
  },
};

/** The sellers with the most published products. */
export async function listFeaturedSellers() {
  const totals = await products
    .aggregate<Totals>([
      { $match: onSale },
      totalsBySeller,
      { $sort: { productCount: -1, _id: 1 } },
      // Some may be blocked, so take a few more than needed.
      { $limit: FEATURED_COUNT * 3 },
    ])
    .toArray();
  const found = await users
    .find({
      _id: { $in: totals.map(({ _id }) => _id) },
      role: "seller",
      status: "active",
    })
    .toArray();
  const byId = new Map(found.map((user) => [user._id.toHexString(), user]));

  return totals
    .flatMap((total) => {
      const user = byId.get(total._id.toHexString());
      return user ? [toSummary(user, total.productCount)] : [];
    })
    .slice(0, FEATURED_COUNT);
}

export async function getSeller(id: ObjectId) {
  const user = await users.findOne({
    _id: id,
    role: "seller",
    status: "active",
  });
  if (!user) throw new ApiError(404, "Seller not found");

  const [total] = await products
    .aggregate<Totals>([
      { $match: { ...onSale, sellerId: id } },
      totalsBySeller,
    ])
    .toArray();
  const ratingCount = total?.ratingCount ?? 0;
  return {
    ...toSummary(user, total?.productCount ?? 0),
    bio: user.sellerProfile?.description || user.bio || "",
    ratingAverage: total && ratingCount ? total.ratingSum / ratingCount : 0,
    ratingCount,
  };
}

/** Public, so never the email or phone. */
function toSummary(user: UserDocument, productCount: number) {
  return {
    id: user._id.toHexString(),
    name: getStoreName(user),
    photo: user.image ?? null,
    productCount,
  };
}

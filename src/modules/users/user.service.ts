import type { ClientSession, Filter, ObjectId } from "mongodb";
import { mongoClient, orders, products, reviews, sessions, users } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { setSellerActive } from "../products/on-sale.js";
import type { Role, Status, UserDocument } from "./user.types.js";
import type { ListUsersQuery, ProfileInput } from "./user.validation.js";

/** What buyers know a seller by. */
export const getStoreName = ({ sellerProfile, name }: UserDocument) =>
  sellerProfile?.storeName ?? name;

/** What people see of their own account. Listed, so new fields can't leak. */
export function toProfile(user: UserDocument) {
  const { _id, name, email, image, phone, role, status } = user;
  const isSeller = role === "seller";
  return {
    id: _id.toHexString(),
    name,
    email,
    image: image ?? null,
    phone: phone ?? null,
    // A seller has one bio: the one on their public page.
    bio: (isSeller && user.sellerProfile?.description) || user.bio || null,
    storeName: isSeller ? getStoreName(user) : null,
    role,
    status,
  };
}

export function updateProfile({ _id }: UserDocument, input: ProfileInput) {
  return mongoClient.withSession((session) =>
    session.withTransaction(async () => {
      const user = await findUser(_id, session);
      const bio = input.bio || null;
      const changes: Partial<UserDocument> = {
        name: input.name,
        image: input.image || null,
        phone: input.phone || null,
        bio,
      };
      if (user.role === "seller") {
        const storeName = input.storeName ?? getStoreName(user);
        changes.sellerProfile = { storeName, description: bio ?? "" };
        // Products carry a copy for searching. Past orders keep the old name.
        await products.updateMany(
          { sellerId: _id },
          { $set: { sellerName: storeName } },
          { session },
        );
      }
      await users.updateOne({ _id }, { $set: changes }, { session });
      return toProfile({ ...user, ...changes });
    }),
  );
}

/** One row of the admin's user table. */
function toRow(user: UserDocument) {
  const { _id, name, email, image, role, status, createdAt } = user;
  return {
    id: _id.toHexString(),
    name,
    email,
    image: image ?? null,
    role,
    status,
    createdAt,
  };
}

export async function listUsers(query: ListUsersQuery) {
  const filter: Filter<UserDocument> = {};
  if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;
  if (query.search) {
    const match = { $regex: escapeRegex(query.search), $options: "i" };
    filter.$or = [{ name: match }, { email: match }];
  }

  const [items, total] = await Promise.all([
    users
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit)
      .toArray(),
    users.countDocuments(filter),
  ]);
  return toPage(items.map(toRow), total, query);
}

/** Everything the admin's "View details" shows about one person. */
export async function getUserDetails(id: ObjectId) {
  const user = await findUser(id);
  const [purchases, reviewCount, productCount] = await Promise.all([
    orders.countDocuments({ buyerId: id, paymentStatus: "paid" }),
    reviews.countDocuments({ buyerId: id, removedAt: null }),
    products.countDocuments({ sellerId: id }),
  ]);
  return {
    ...toProfile(user),
    createdAt: user.createdAt,
    applicationStatus: user.sellerApplication?.status ?? null,
    purchases,
    reviews: reviewCount,
    products: productCount,
  };
}

export function changeRole(id: ObjectId, role: Role) {
  return mongoClient.withSession((session) =>
    session.withTransaction(async () => {
      const user = await findUser(id, session);
      if (user.role === role) return toRow(user);

      if (user.sellerApplication?.status === "pending") {
        throw new ApiError(409, "Review this user’s seller application first");
      }
      await keepAnActiveAdmin(user, session);

      const changes: Partial<UserDocument> = { role };
      if (role === "seller" && !user.sellerProfile) {
        changes.sellerProfile = { storeName: user.name, description: "" };
      }
      await users.updateOne({ _id: id }, { $set: changes }, { session });
      await updateShop({ ...user, ...changes }, session);
      return toRow({ ...user, ...changes });
    }),
  );
}

export function changeStatus(id: ObjectId, status: Status) {
  return mongoClient.withSession((session) =>
    session.withTransaction(async () => {
      const user = await findUser(id, session);
      if (user.status === status) return toRow(user);

      if (status === "blocked") {
        await keepAnActiveAdmin(user, session);
        await sessions.deleteMany({ userId: id }, { session });
      }
      await users.updateOne({ _id: id }, { $set: { status } }, { session });
      await updateShop({ ...user, status }, session);
      return toRow({ ...user, status });
    }),
  );
}

/** Only active sellers have products on sale. */
const updateShop = ({ _id, role, status }: UserDocument, session: ClientSession) =>
  setSellerActive(_id, role === "seller" && status === "active", session);

async function findUser(id: ObjectId, session?: ClientSession) {
  const user = await users.findOne({ _id: id }, { session });
  if (!user) throw new ApiError(404, "User not found");
  return user;
}

/** Call before demoting or blocking someone. */
async function keepAnActiveAdmin(user: UserDocument, session: ClientSession) {
  if (user.role !== "admin" || user.status !== "active") return;
  if ((await lockActiveAdmins(session)) <= 1) {
    throw new ApiError(409, "This is the only active admin");
  }
}

/**
 * Counts the active admins by writing to them. If two admins demote each other
 * at the same moment, the writes clash and MongoDB runs the second one again,
 * so it sees the first. A plain count would let both through.
 */
async function lockActiveAdmins(session: ClientSession) {
  const { matchedCount } = await users.updateMany(
    { role: "admin", status: "active" },
    { $inc: { adminLock: 1 } },
    { session },
  );
  return matchedCount;
}

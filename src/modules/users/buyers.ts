/** Who bought something, for the admin's tables. */
import type { ObjectId } from "mongodb";
import { users } from "../../config/db.js";
import { escapeRegex } from "../../utils/escapeRegex.js";

export type Buyer = { name: string; email: string | null };

/** Looks people up once, then finds each by ID. */
export async function findBuyers(ids: ObjectId[]) {
  const found = await users.find({ _id: { $in: ids } }).toArray();
  const byId = new Map(found.map((user) => [user._id.toHexString(), user]));
  return (id: ObjectId): Buyer => {
    const user = byId.get(id.toHexString());
    return user
      ? { name: user.name, email: user.email }
      : { name: "Deleted user", email: null };
  };
}

export async function findIdsByEmail(search: string) {
  const found = await users
    .find({ email: { $regex: escapeRegex(search), $options: "i" } })
    .project<{ _id: ObjectId }>({ _id: 1 })
    .toArray();
  return found.map(({ _id }) => _id);
}

import type { Filter, ObjectId, UpdateFilter } from "mongodb";
import { users } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { skipFor, toPage } from "../../utils/pagination.js";
import { findCategoryId } from "../categories/category.service.js";
import { setSellerActive } from "../products/on-sale.js";
import type { SellerApplication, UserDocument } from "../users/user.types.js";
import type {
  ApplicationInput,
  ListApplicationsQuery,
  Review,
} from "./seller-application.validation.js";

export async function submitApplication(
  userId: ObjectId,
  input: ApplicationInput,
) {
  await findCategoryId(input.category);

  const sellerApplication: SellerApplication = {
    storeName: input.storeName,
    storeDescription: input.storeDescription,
    category: input.category,
    portfolioUrl: input.portfolioUrl || null,
    phone: input.phone,
    status: "pending",
    submittedAt: new Date(),
    reviewedAt: null,
    rejectionReason: null,
  };

  // The conditions are part of the update, so a double click can't apply twice.
  const { matchedCount } = await users.updateOne(
    {
      _id: userId,
      role: "buyer",
      "sellerApplication.status": { $ne: "pending" },
    },
    { $set: { sellerApplication } },
  );
  if (!matchedCount) {
    throw new ApiError(409, "Your application is already being reviewed");
  }
  return sellerApplication;
}

export async function listApplications(query: ListApplicationsQuery) {
  const filter: Filter<UserDocument> = {
    "sellerApplication.status": query.status ?? { $exists: true },
  };

  const [found, total] = await Promise.all([
    users
      .find(filter)
      .sort({ "sellerApplication.submittedAt": -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit)
      .toArray(),
    users.countDocuments(filter),
  ]);
  return toPage(found.map(toRow), total, query);
}

/** Approving makes the user a seller in the same update. */
export async function reviewApplication(userId: ObjectId, review: Review) {
  const user = await users.findOne({ _id: userId });
  const application = user?.sellerApplication;
  if (!application) throw new ApiError(404, "Application not found");

  const reviewed = {
    "sellerApplication.status": review.status,
    "sellerApplication.reviewedAt": new Date(),
  };
  const changes: UpdateFilter<UserDocument>["$set"] =
    review.status === "approved"
      ? {
          ...reviewed,
          role: "seller",
          sellerProfile: {
            storeName: application.storeName,
            description: application.storeDescription,
          },
        }
      : { ...reviewed, "sellerApplication.rejectionReason": review.reason };

  const updated = await users.findOneAndUpdate(
    {
      _id: userId,
      role: "buyer",
      "sellerApplication.status": "pending",
      // Still the application that was read above.
      "sellerApplication.submittedAt": application.submittedAt,
    },
    { $set: changes },
    { returnDocument: "after" },
  );
  if (!updated) throw new ApiError(409, "This application was already reviewed");
  // They may have sold here before.
  if (updated.role === "seller") {
    await setSellerActive(userId, updated.status === "active");
  }
  return toRow(updated);
}

/** One row of the admin's applications table. */
function toRow({ _id, name, email, role, sellerApplication }: UserDocument) {
  return {
    userId: _id.toHexString(),
    name,
    email,
    role,
    application: sellerApplication,
  };
}

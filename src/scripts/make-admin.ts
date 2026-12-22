/**
 * Makes an existing account an admin. There is no admin sign-up, so this is
 * how the first one is created: npm run make-admin -- name@example.com
 */
import { mongoClient, users } from "../config/db.js";
import { changeRole } from "../modules/users/user.service.js";
import { ApiError } from "../utils/ApiError.js";

const email = process.argv[2]?.trim().toLowerCase();

try {
  if (!email) {
    throw new ApiError(400, "Usage: npm run make-admin -- name@example.com");
  }
  const user = await users.findOne({ email });
  if (!user) throw new ApiError(404, `No account uses ${email}. Register first.`);
  if (user.status !== "active") throw new ApiError(409, `${email} is blocked.`);

  await changeRole(user._id, "admin");
  console.log(`${email} is now an admin.`);
} catch (error) {
  console.error(error instanceof ApiError ? error.message : error);
  process.exitCode = 1;
} finally {
  await mongoClient.close();
}

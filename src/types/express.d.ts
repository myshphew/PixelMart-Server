import type { WithId } from "mongodb";
import type { UserDocument } from "../modules/users/user.types.js";

declare global {
  namespace Express {
    interface Request {
      /** Set by verifyToken, straight from the database. */
      user?: WithId<UserDocument>;
    }
  }
}

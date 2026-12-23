import type { ClientSession } from "mongodb";
import { mongoClient } from "../config/db.js";

/** All the writes happen, or none do. Pass the session to every query. */
export const inTransaction = <T>(run: (session: ClientSession) => Promise<T>) =>
  mongoClient.withSession((session) =>
    session.withTransaction(() => run(session)),
  );

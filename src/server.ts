import { app } from "./app.js";
import { mongoClient } from "./config/db.js";
import { env } from "./config/env.js";
import { createIndexes } from "./config/indexes.js";

await mongoClient.connect();
await createIndexes();
console.log("Connected to MongoDB");

app.listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`Server listening on http://localhost:${env.PORT}`);
});

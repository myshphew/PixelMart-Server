import { app } from "./app.js";
import { mongoClient } from "./config/db.js";
import { env } from "./config/env.js";

await mongoClient.connect();
console.log("Connected to MongoDB");

app.listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`Server listening on http://localhost:${env.PORT}`);
});

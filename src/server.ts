import { app } from "./app.js";
import { mongoClient } from "./config/db.js";
import { env } from "./config/env.js";
import { createIndexes } from "./config/indexes.js";
import { stripe } from "./config/stripe.js";
import { syncOrders } from "./modules/payments/payment.service.js";

const SYNC_EVERY = 10 * 60_000;

await mongoClient.connect();
await createIndexes();
console.log("Connected to MongoDB");

app.listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`Server listening on http://localhost:${env.PORT}`);
});

// Catches payments of buyers who never came back, if Stripe's message got lost.
if (stripe) {
  void syncOrders();
  setInterval(() => void syncOrders(), SYNC_EVERY);
}

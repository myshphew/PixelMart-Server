import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { connectDb } from "./middlewares/connectDb.js";
import { errorHandler, notFound } from "./middlewares/errorHandler.js";
import { aiRoutes } from "./modules/ai/ai.routes.js";
import { cartRoutes } from "./modules/cart/cart.routes.js";
import { categoryRoutes } from "./modules/categories/category.routes.js";
import { earningsRoutes } from "./modules/earnings/earnings.routes.js";
import { orderRoutes } from "./modules/orders/order.routes.js";
import { paymentRoutes } from "./modules/payments/payment.routes.js";
import { paymentWebhook } from "./modules/payments/payment.webhook.js";
import { productRoutes } from "./modules/products/product.routes.js";
import { reviewRoutes } from "./modules/reviews/review.routes.js";
import { salesRoutes } from "./modules/sales/sales.routes.js";
import { sellerApplicationRoutes } from "./modules/seller-applications/seller-application.routes.js";
import { sellerRoutes } from "./modules/sellers/seller.routes.js";
import { statsRoutes } from "./modules/stats/stats.routes.js";
import { uploadRoutes } from "./modules/uploads/upload.routes.js";
import { userRoutes } from "./modules/users/user.routes.js";
import { wishlistRoutes } from "./modules/wishlist/wishlist.routes.js";

export const app = express();

// Hosts put one proxy in front of the app. This makes req.ip the visitor's
// address, so visitors don't share one rate limit.
app.set("trust proxy", 1);

app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL }));
app.use("/api", connectDb);
app.use(paymentWebhook);
app.use(express.json());

app.get("/", (_req, res) => {
  res.json({ message: "PixelMart API is running" });
});

app.use("/api/users", userRoutes);
app.use("/api/seller-applications", sellerApplicationRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/products", productRoutes);
app.use("/api/sellers", sellerRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/sales", salesRoutes);
app.use("/api/earnings", earningsRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/stats", statsRoutes);

app.use(notFound);
app.use(errorHandler);

/** Vercel runs this file and serves its default export. Elsewhere, server.ts does. */
export default app;

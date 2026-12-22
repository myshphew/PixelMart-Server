import Stripe from "stripe";
import { env } from "./env.js";

/** Null without a key. Payments then answer "not available yet". */
export const stripe = env.STRIPE_SECRET_KEY
  ? new Stripe(env.STRIPE_SECRET_KEY)
  : null;

/** Proves that a webhook call really comes from Stripe. */
export const stripeWebhookSecret = env.STRIPE_WEBHOOK_SECRET;

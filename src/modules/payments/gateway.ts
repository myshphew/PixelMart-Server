/** Everything that knows about Stripe, so the gateway can be swapped here. */
import type Stripe from "stripe";
import { env } from "../../config/env.js";
import { stripe, stripeWebhookSecret } from "../../config/stripe.js";
import { ApiError } from "../../utils/ApiError.js";
import type { OrderDocument } from "../orders/order.types.js";

/** Stripe's minimum is 30 minutes. One more allows for slow clocks. */
const SESSION_MINUTES = 31;

function getStripe() {
  if (stripe) return stripe;
  console.error("Payments need STRIPE_SECRET_KEY in .env");
  throw new ApiError(503, "Payments aren’t available yet. Try again later.");
}

/** Opens a payment page for an order. Prices come from the order, never the buyer. */
export async function createSession(order: OrderDocument, cancelPath: string) {
  const metadata = { orderId: order._id.toHexString() };
  const session = await getStripe().checkout.sessions.create(
    {
      mode: "payment",
      // Cards confirm at once. Slower methods would need more order states.
      allowed_payment_method_types: ["card"],
      // Link would add bank payments and Klarna.
      wallet_options: { link: { display: "never" } },
      // Keeps the amount in dollars, so it can be compared with the order.
      adaptive_pricing: { enabled: false },
      line_items: order.items.map(({ name, price }) => ({
        quantity: 1,
        price_data: {
          currency: order.currency,
          unit_amount: price,
          product_data: { name },
        },
      })),
      metadata,
      payment_intent_data: { metadata },
      expires_at: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
      // Stripe fills in the ID.
      success_url: `${env.CLIENT_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: env.CLIENT_URL + cancelPath,
    },
    { idempotencyKey: `order-${metadata.orderId}` },
  );
  if (!session.url) throw new Error("Stripe returned a session without a URL");
  return { id: session.id, url: session.url };
}

/** Closes a payment page. False when the buyer already paid there. */
export async function closeSession(sessionId: string) {
  const { sessions } = getStripe().checkout;
  try {
    await sessions.expire(sessionId);
    return true;
  } catch (error) {
    // Only open sessions can be closed, so see what became of this one.
    const { status } = await sessions.retrieve(sessionId);
    if (status === "expired") return true;
    if (status === "complete") return false;
    throw error;
  }
}

export type PaymentEvent = {
  type: "paid" | "expired";
  /** Null when we asked Stripe ourselves. */
  eventId: string | null;
  sessionId: string;
  orderId: string;
  transactionId: string | null;
  amount: number | null;
  currency: string | null;
};

/** Checks the signature, then returns the event, or null if we don't need it. */
export function readEvent(
  body: unknown,
  signature: string | undefined,
): PaymentEvent | null {
  if (!stripeWebhookSecret) {
    console.error("Payments need STRIPE_WEBHOOK_SECRET in .env");
    throw new ApiError(503, "Webhook is not set up");
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(
      body as Buffer,
      signature ?? "",
      stripeWebhookSecret,
    );
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "Invalid signature");
  }

  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.expired"
  ) {
    return null;
  }
  const type =
    event.type === "checkout.session.completed" ? "paid" : "expired";
  return toPaymentEvent(event.data.object, type, event.id);
}

/** Asks Stripe about a payment page. Null while nothing is decided. */
export async function checkSession(
  sessionId: string,
): Promise<PaymentEvent | null> {
  // Someone may be waiting for this, and it is tried again later anyway.
  const session = await getStripe().checkout.sessions.retrieve(
    sessionId,
    {},
    { timeout: 5_000, maxNetworkRetries: 0 },
  );
  if (session.status === "complete") return toPaymentEvent(session, "paid");
  if (session.status === "expired") return toPaymentEvent(session, "expired");
  return null;
}

function toPaymentEvent(
  session: Stripe.Checkout.Session,
  type: PaymentEvent["type"],
  eventId: string | null = null,
): PaymentEvent | null {
  if (type === "paid" && session.payment_status !== "paid") return null;

  const { payment_intent: payment } = session;
  return {
    type,
    eventId,
    sessionId: session.id,
    orderId: session.metadata?.orderId ?? "",
    transactionId: typeof payment === "string" ? payment : (payment?.id ?? null),
    amount: session.amount_total,
    currency: session.currency,
  };
}

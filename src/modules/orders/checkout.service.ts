import { ObjectId } from "mongodb";
import { orders, products } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { closeSession, createSession } from "../payments/gateway.js";
import { failOrder, syncOrders } from "../payments/payment.service.js";
import { onSale } from "../products/on-sale.js";
import type { ProductDocument } from "../products/product.types.js";
import { findSavedProducts, isSaved } from "../users/saved-products.service.js";
import type { UserDocument } from "../users/user.types.js";
import { toDetails } from "./order.service.js";
import type { OrderDocument } from "./order.types.js";
import type { CheckoutInput } from "./order.validation.js";
import { assertCanBuy, getTotals, splitPrice } from "./quote.js";

/** Stripe refuses smaller payments. Cents. */
const MIN_TOTAL = 50;

/** What the buyer is about to pay: one product, or everything in the cart. */
export async function previewOrder(user: UserDocument, productId?: ObjectId) {
  const chosen = productId
    ? await loadProducts([productId])
    : await findSavedProducts(user, "cart");
  await assertCanBuy(user._id, chosen);
  return {
    items: chosen.map((product) => ({
      productId: product._id.toHexString(),
      name: product.name,
      thumbnail: product.thumbnail,
      sellerName: product.sellerName,
      regularPrice: product.regularPrice,
      price: product.finalPrice,
    })),
    ...getTotals(chosen),
  };
}

/** Saves a pending order and returns the payment page's address. */
export async function startCheckout(
  user: UserDocument,
  { productIds, total }: CheckoutInput,
) {
  const chosen = await loadProducts(productIds);
  await assertCanBuy(user._id, chosen);

  const totals = getTotals(chosen);
  if (totals.total !== total) {
    throw new ApiError(409, "A price has changed. Check the new total first.", {
      code: "PRICE_CHANGED",
    });
  }
  if (total < MIN_TOTAL) {
    throw new ApiError(409, "This order is too small to pay by card");
  }
  await closeEarlierCheckouts(user._id, productIds);

  const order: OrderDocument = {
    _id: new ObjectId(),
    buyerId: user._id,
    items: chosen.map(toOrderItem),
    ...totals,
    currency: "usd",
    paymentStatus: "pending",
    orderStatus: "pending",
    gateway: "stripe",
    sessionId: null,
    transactionId: null,
    paidAt: null,
    createdAt: new Date(),
  };
  await orders.insertOne(order);

  try {
    const { id, url } = await createSession(order, getCancelPath(user, productIds));
    await orders.updateOne({ _id: order._id }, { $set: { sessionId: id } });
    return { url };
  } catch (error) {
    // Nobody saw a payment page, so there is nothing to keep.
    await orders.deleteOne({ _id: order._id });
    if (error instanceof ApiError) throw error;
    console.error("Could not start a payment:", error);
    throw new ApiError(502, "We couldn’t open the payment page. Try again.");
  }
}

/** The order behind a payment page, for the page buyers return to. */
export async function getOrderBySession(buyerId: ObjectId, sessionId: string) {
  await syncOrders({ buyerId, sessionId });
  const order = await orders.findOne({ buyerId, sessionId });
  if (!order) throw new ApiError(404, "Purchase not found");
  return toDetails(order);
}

async function loadProducts(ids: ObjectId[]) {
  const found = await products
    .find({ _id: { $in: ids }, ...onSale })
    .toArray();
  if (found.length !== ids.length) {
    throw new ApiError(409, "A product is no longer available", {
      code: "UNAVAILABLE",
    });
  }
  return found;
}

function toOrderItem(product: ProductDocument): OrderDocument["items"][number] {
  return {
    productId: product._id,
    name: product.name,
    thumbnail: product.thumbnail,
    fileType: product.fileType,
    fileSize: product.fileSize,
    sellerId: product.sellerId,
    sellerName: product.sellerName,
    regularPrice: product.regularPrice,
    price: product.finalPrice,
    ...splitPrice(product.finalPrice),
    downloads: [],
  };
}

/** Closes open payment pages for the same products, so nobody pays twice. */
async function closeEarlierCheckouts(buyerId: ObjectId, productIds: ObjectId[]) {
  const earlier = await orders
    .find({
      buyerId,
      paymentStatus: "pending",
      "items.productId": { $in: productIds },
    })
    .toArray();
  for (const { _id, sessionId } of earlier) {
    if (sessionId && !(await closeSession(sessionId))) {
      throw new ApiError(
        409,
        "You already paid for this. It will show up in your purchases soon.",
      );
    }
    await failOrder(_id);
  }
}

/** Where "back" on the payment page leads. */
function getCancelPath(user: UserDocument, productIds: ObjectId[]) {
  const isFromCart = productIds.every((id) => isSaved(user, "cart", id));
  return isFromCart
    ? "/payment/cancelled"
    : `/payment/cancelled?product=${productIds[0]?.toHexString()}`;
}

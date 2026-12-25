import request from "supertest";
import Stripe from "stripe";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { createIndexes } from "../src/config/indexes.js";
import { syncOrders } from "../src/modules/payments/payment.service.js";
import type { ProductDocument } from "../src/modules/products/product.types.js";
import type { UserDocument } from "../src/modules/users/user.types.js";
import { addOrder } from "./addOrder.js";
import { addProduct, fonts } from "./addProduct.js";
import { addUser, call } from "./asUser.js";
import { categories, dropTestDb, orders, payments, products, testUri, users } from "./testDb.js";

const SECRET = "whsec_test";
const sdk = new Stripe("sk_test_unused");
const sessions = vi.hoisted(() => ({
  create: vi.fn(),
  expire: vi.fn(),
  retrieve: vi.fn(),
}));

vi.mock("../src/config/db.js", () => import("./testDb.js"));
vi.mock("../src/config/stripe.js", () => ({
  stripeWebhookSecret: "whsec_test",
  // The real signature check, but no calls to Stripe.
  stripe: { checkout: { sessions }, webhooks: new Stripe("sk_test_unused").webhooks },
}));

describe.skipIf(!testUri)("checkout", () => {
  let buyer: UserDocument;
  let product: ProductDocument;

  beforeAll(createIndexes);

  beforeEach(async () => {
    await Promise.all(
      [users, products, categories, orders, payments].map((c) => c.deleteMany({})),
    );
    await categories.insertOne(fonts);
    buyer = await addUser();
    product = await addProduct({ status: "approved", regularPrice: 4800, finalPrice: 3605 });
    let count = 0;
    sessions.create.mockReset().mockImplementation(async () => {
      count += 1;
      return { id: `cs_test_${count}`, url: `https://pay.test/${count}` };
    });
    sessions.expire.mockReset().mockResolvedValue({});
    sessions.retrieve.mockReset().mockResolvedValue({ status: "open" });
  });

  afterAll(dropTestDb);

  const checkout = (bought: ProductDocument[], changes: object = {}) =>
    call(buyer, "post", "/orders/checkout", {
      productIds: bought.map(({ _id }) => _id),
      total: bought.reduce((sum, { finalPrice }) => sum + finalPrice, 0),
      ...changes,
    });

  function send(event: object, secret = SECRET) {
    const payload = JSON.stringify(event);
    return request(app)
      .post("/api/payments/webhook")
      .set("content-type", "application/json")
      .set("stripe-signature", sdk.webhooks.generateTestHeaderString({ payload, secret }))
      .send(payload);
  }

  async function event(type: string, changes: object = {}) {
    const order = await orders.findOne({}, { sort: { _id: -1 } });
    return {
      id: "evt_1",
      object: "event",
      type: `checkout.session.${type}`,
      data: {
        object: {
          id: order?.sessionId,
          payment_status: "paid",
          payment_intent: "pi_1",
          amount_total: order?.total,
          currency: "usd",
          metadata: { orderId: order?._id.toHexString() },
          ...changes,
        },
      },
    };
  }

  it("previews one product or the cart, from the database's prices", async () => {
    const other = await addProduct({ status: "approved" });
    const preview = (body: object) => call(buyer, "post", "/orders/preview", body);
    expect((await preview({ productId: product._id })).body).toMatchObject({
      subtotal: 4800,
      discount: 1195,
      total: 3605,
    });
    expect((await preview({})).body.items).toEqual([]);
    for (const { _id } of [product, other]) {
      await call(buyer, "post", "/cart", { productId: _id });
    }
    expect((await preview({})).body).toMatchObject({ total: 6805 });
    expect((await preview({ productId: (await addProduct())._id })).status).toBe(409);
  });

  it("saves a pending order with the 10% split and asks for that amount", async () => {
    const res = await checkout([product]);
    expect(res.body).toEqual({ url: "https://pay.test/1" });
    const order = await orders.findOne({});
    expect(order).toMatchObject({ paymentStatus: "pending", sessionId: "cs_test_1", total: 3605 });
    expect(order?.items[0]).toMatchObject({ commission: 361, sellerNet: 3244 });
    const [session] = sessions.create.mock.calls[0]!;
    expect(session.line_items[0].price_data.unit_amount).toBe(3605);
    expect(session.cancel_url).toContain(`?product=${product._id}`);
  });

  it("refuses a changed price and products they can't buy", async () => {
    expect((await checkout([product], { total: 1 })).body.code).toBe("PRICE_CHANGED");
    expect((await checkout([await addProduct()])).body.code).toBe("UNAVAILABLE");
    expect((await checkout([])).status).toBe(400);
    expect((await checkout([product, product])).status).toBe(400);
    const own = await addProduct({ status: "approved", sellerId: buyer._id });
    expect((await checkout([own])).status).toBe(409);
    await addOrder(buyer, [product]);
    expect((await checkout([product])).status).toBe(409);
    expect(await orders.countDocuments({ paymentStatus: "pending" })).toBe(0);
    const seller = await addUser({ role: "seller" });
    expect((await call(seller, "post", "/orders/checkout", {})).status).toBe(403);
  });

  it("keeps nothing when Stripe can't be reached", async () => {
    sessions.create.mockRejectedValue(new Error("down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await checkout([product])).status).toBe(502);
    expect(await orders.countDocuments()).toBe(0);
    log.mockRestore();
  });

  it("marks the order paid once, however often Stripe says so", async () => {
    await call(buyer, "post", "/cart", { productId: product._id });
    await call(buyer, "put", `/wishlist/${product._id}`);
    await checkout([product]);
    const path = "/orders/by-session/cs_test_1";
    expect((await call(buyer, "get", path)).body.paymentStatus).toBe("pending");

    const paid = await event("completed");
    const answers = await Promise.all([send(paid), send(paid), send(paid)]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect((await send(paid)).status).toBe(200);

    expect((await call(buyer, "get", path)).body).toMatchObject({
      paymentStatus: "paid",
      orderStatus: "completed",
      transactionId: "pi_1",
    });
    expect((await call(await addUser(), "get", path)).status).toBe(404);
    expect(await payments.countDocuments()).toBe(1);
    expect((await products.findOne({ _id: product._id }))?.totalSales).toBe(1);
    expect(await users.findOne({ _id: buyer._id })).toMatchObject({
      cart: [],
      wishlist: [],
    });

    // An "expired" event that arrives late changes nothing.
    await send(await event("expired"));
    expect((await orders.findOne({}))?.paymentStatus).toBe("paid");
  });

  describe("when Stripe's message never arrives", () => {
    const answer = async (status: string, changes: object = {}) =>
      sessions.retrieve.mockResolvedValue({
        ...(await event("completed", changes)).data.object,
        status,
      });

    it("asks Stripe when the buyer opens their order or purchases", async () => {
      for (const getPath of [
        () => "/orders/by-session/cs_test_1",
        () => "/orders/me",
        (id: string) => `/orders/me/${id}`,
      ]) {
        await Promise.all([orders, payments].map((c) => c.deleteMany({})));
        sessions.create.mockResolvedValue({ id: "cs_test_1", url: "https://pay.test/1" });
        await checkout([product]);
        await answer("complete");
        const id = String((await orders.findOne({}))?._id);
        const { body } = await call(buyer, "get", getPath(id));
        expect((body.items && body.total === 1 ? body.items[0] : body).paymentStatus).toBe("paid");
        // The webhook arriving late changes nothing.
        expect((await send(await event("completed"))).status).toBe(200);
        expect(await payments.countDocuments()).toBe(1);
      }
      expect((await products.findOne({ _id: product._id }))?.totalSales).toBe(3);
    });

    it("counts a sale once when both arrive together", async () => {
      await checkout([product]);
      await answer("complete");
      await Promise.all([send(await event("completed")), syncOrders(), syncOrders()]);
      expect((await orders.findOne({}))?.paymentStatus).toBe("paid");
      expect(await payments.countDocuments()).toBe(1);
      expect((await products.findOne({ _id: product._id }))?.totalSales).toBe(1);
    });

    it("doesn't trust open, unpaid or wrong payments, and survives errors", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      await checkout([product]);
      const status = async () =>
        (await call(buyer, "get", "/orders/me")).body.items[0].paymentStatus;
      await answer("open");
      expect(await status()).toBe("pending");
      await answer("complete", { payment_status: "unpaid" });
      expect(await status()).toBe("pending");
      await answer("complete", { amount_total: 1 });
      expect(await status()).toBe("pending");
      sessions.retrieve.mockRejectedValue(new Error("down"));
      expect(await status()).toBe("pending");
      expect(await payments.countDocuments()).toBe(0);
      sessions.retrieve.mockReset();
      await answer("expired", { payment_status: "unpaid" });
      expect(await status()).toBe("failed");
      expect(await payments.countDocuments({ status: "failed" })).toBe(1);
      log.mockRestore();
    });
  });

  it("ignores forged, unpaid and wrong amounts", async () => {
    await checkout([product]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await send(await event("completed"), "whsec_wrong")).status).toBe(400);
    expect((await request(app).post("/api/payments/webhook").send({})).status).toBe(400);
    expect((await send(await event("completed", { amount_total: 1 }))).status).toBe(400);
    expect((await send(await event("completed", { currency: "bdt" }))).status).toBe(400);
    expect((await send(await event("completed", { payment_status: "unpaid" }))).status).toBe(200);
    log.mockRestore();
    expect((await orders.findOne({}))?.paymentStatus).toBe("pending");
    expect(await payments.countDocuments()).toBe(0);
  });

  it("cancels the order when the payment page expires", async () => {
    await checkout([product]);
    // Stripe can send an event more than once.
    await send(await event("expired"));
    await send(await event("expired"));
    expect(await orders.findOne({})).toMatchObject({
      paymentStatus: "failed",
      orderStatus: "cancelled",
    });
    expect(await payments.find().toArray()).toMatchObject([
      { status: "failed", transactionId: "cs_test_1", amount: product.finalPrice },
    ]);
  });

  it("closes an earlier payment page for the same product", async () => {
    await checkout([product]);
    expect((await checkout([product])).status).toBe(200);
    expect(sessions.expire).toHaveBeenCalledWith("cs_test_1");
    const statuses = (await orders.find().sort({ _id: 1 }).toArray()).map((o) => o.paymentStatus);
    expect(statuses).toEqual(["failed", "pending"]);

    // Already paid there, but the webhook hasn't arrived yet.
    sessions.expire.mockRejectedValue(new Error("not open"));
    sessions.retrieve.mockResolvedValue({ status: "complete" });
    expect((await checkout([product])).status).toBe(409);
  });

  it("limits how often one buyer can start a checkout", async () => {
    const statuses = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await checkout([], {})).status);
    expect(statuses.at(-1)).toBe(429);
  });
});

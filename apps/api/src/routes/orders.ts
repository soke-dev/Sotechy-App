import { zValidator } from "@hono/zod-validator";
import { and, asc, desc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { PaymentInstructions } from "@sotechy/shared";
import { db, schema } from "../db/client";
import { audit } from "../lib/audit";
import { requireAuth, type AppEnv } from "../lib/auth";
import { badRequest, HttpError, notFound } from "../lib/errors";
import { requireFeature } from "../services/features";
import { bankTransferAvailable, stablecoinAvailable } from "../services/bank-pay";
import { cancelOrder, placeOrder, setOrderTokens, updateOrderStatus } from "../services/orders";
import { finalDueNow, holdFinal } from "../services/payouts";
import { xlayerAvailableFor, xlayerIssue, xlayerReceived } from "../services/xlayer";
import { stellarAvailableFor } from "../services/stellar";
import { sendEmailLater } from "../lib/email";
import { orderNotReceivedEmail } from "../emails/templates";
import { sendPushLater } from "../services/push";
import { getSetting } from "../services/settings";
import { orderTokensTx } from "../services/tokens";

const { orders, orderItems, payments, orderStatusHistory } = schema;

export const paymentMethodSchema = z.enum(["bank_transfer", "online", "crypto", "cash", "pos_terminal"]);
export const lineSchema = z.object({ variantId: z.uuid(), quantity: z.number().int().positive().max(100), offerId: z.uuid().optional() });

const placeOrderSchema = z.object({
  items: z.array(lineSchema).min(1).max(50),
  fulfilmentType: z.enum(["delivery", "pickup"]),
  branchId: z.uuid(),
  deliveryAddress: z
    .object({
      recipientName: z.string().min(1),
      phone: z.string().min(5),
      line1: z.string().min(1),
      line2: z.string().optional(),
      city: z.string().min(1),
      state: z.string().min(1),
    })
    .optional(),
  paymentMethod: paymentMethodSchema,
  cryptoAsset: z.string().optional(),
  promoCode: z.string().max(40).optional(),
  idempotencyKey: z.string().min(8).max(100),
  pickupZoneId: z.uuid().optional(),
  pickupPlace: z.string().trim().max(140).optional(),
  tokens: z.array(z.object({ ticker: z.string().min(1).max(12), amount: z.number().int().min(0).max(1_000_000_000) })).max(2).optional(),
});

/** Full order with items, payments, history and how-to-pay instructions. */
/** The products a customer has reviewed */
async function reviewedBy(userId: string) {
  const rows = await db.select({ productId: schema.productReviews.productId }).from(schema.productReviews).where(eq(schema.productReviews.userId, userId));
  return new Set(rows.map((r) => r.productId));
}

export async function loadOrderDetail(orderId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order) return null;

  const [items, paymentRows, history, branch, method, refundRows] = await Promise.all([
    itemsWithImages([orderId]),
    db.select().from(payments).where(eq(payments.orderId, orderId)).orderBy(desc(payments.createdAt)),
    db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, orderId)).orderBy(asc(orderStatusHistory.createdAt)),
    order.branchId ? db.select().from(schema.branches).where(eq(schema.branches.id, order.branchId)) : Promise.resolve([]),
    db.select().from(schema.paymentMethods).where(eq(schema.paymentMethods.code, order.paymentMethod)),
    db.select().from(schema.refunds).where(eq(schema.refunds.orderId, orderId)).orderBy(desc(schema.refunds.createdAt)),
  ]);

  let paymentInstructions: PaymentInstructions | null = null;
  if (order.status === "pending_payment") {
    paymentInstructions = { method: order.paymentMethod, text: method[0]?.instructions ?? null };
    if (order.paymentMethod === "bank_transfer") {
      const bank = await getSetting<{ bankName: string | null; accountName: string | null; accountNumber: string | null }>("bank_transfer");
      Object.assign(paymentInstructions, bank);
    }
    if (order.paymentMethod === "crypto" && order.cryptoAsset) {
      const [asset] = await db.select().from(schema.cryptoAssets).where(eq(schema.cryptoAssets.symbol, order.cryptoAsset));
      Object.assign(paymentInstructions, {
        cryptoAsset: asset?.symbol,
        cryptoNetwork: asset?.network,
        receivingAddress: asset?.receivingAddress,
      });
    }
  }

  // A pickup order is collected at the store's pickup location, or at a change Sotechy approved
  let pickupLocation: string | null = null;
  let pickupMapUrl: string | null = null;
  if (order.fulfilmentType === "pickup") {
    const [zone] = order.deliveryZoneId
      ? await db.select({ point: schema.deliveryZones.pickupPoint, address: schema.deliveryZones.pickupAddress, places: schema.deliveryZones.pickupPlaces }).from(schema.deliveryZones).where(eq(schema.deliveryZones.id, order.deliveryZoneId))
      : [];
    pickupLocation = order.pickupChangeStatus === "approved" ? order.pickupChangePoint : (order.pickupSpot ?? ([zone?.point, zone?.address].filter(Boolean).join(", ") || null));
    // The chosen point's map link, when the store added one
    const place = (zone?.places ?? []).find((p) => [p.name, p.address].filter(Boolean).join(", ") === pickupLocation) ?? (order.pickupSpot ? undefined : zone?.places?.[0]);
    pickupMapUrl = order.pickupChangeStatus === "approved" ? null : (place?.mapUrl ?? null);
  }
  // The store's token can pay towards its orders (with $SOTECHY)
  const [seller] = order.merchantId ? await db.select({ ticker: schema.merchants.ticker }).from(schema.merchants).where(eq(schema.merchants.id, order.merchantId)) : [];
  const reviewed = order.customerId ? await reviewedBy(order.customerId) : new Set<string>();
  // The tokens put towards it, on chain (once written)
  const tokensTxUrl = order.tokensValue > 0 ? await orderTokensTx(order.id).catch(() => null) : null;
  const { idempotencyKey: _k, pickupChangePoint: _p, pickupChangeStatus: _ps, pickupChangeAt: _pa, ...publicOrder } = order;
  return { ...publicOrder, items, payments: paymentRows.map(({ raw: _raw, ...p }) => p),
    // The order's refunds with how they were sent (staff ids left out)
    tokensTxUrl,
    refunds: refundRows.map(({ requestedBy: _r, processedBy: _pb, paymentId: _pi, orderId: _o, ...r }) => r), history, branch: branch[0] ?? null, paymentInstructions, pickupLocation, pickupMapUrl, storeTicker: seller?.ticker ?? null,
    // Products in it the customer has already reviewed (one review each)
    reviewedProductIds: items.map((i) => i.productId).filter((id): id is string => !!id && reviewed.has(id)) };
}

/** Order items with the product's first photo, for thumbnails. */
export async function itemsWithImages(orderIds: string[]) {
  if (orderIds.length === 0) return [];
  return db
    .select({ ...getTableColumns(orderItems), productId: schema.products.id, imageUrl: sql<string | null>`${schema.products.images}[1]` })
    .from(orderItems)
    .leftJoin(schema.productVariants, eq(schema.productVariants.id, orderItems.variantId))
    .leftJoin(schema.products, eq(schema.products.id, schema.productVariants.productId))
    .where(inArray(orderItems.orderId, orderIds));
}

export const orderRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .post("/", zValidator("json", placeOrderSchema), async (c) => {
    const input = c.req.valid("json");
    const features = await requireFeature("ordering", "Online ordering is paused right now. Please try again later.");
    if (input.fulfilmentType === "delivery" && !features.delivery) throw badRequest("Delivery isn't available right now. Choose store pickup.");
    if (input.fulfilmentType === "pickup" && !features.pickup) throw badRequest("Store pickup isn't available right now. Choose delivery.");
    if (input.promoCode && !features.promoCodes) throw badRequest("Promo codes can't be used right now");
    // Don't take an order nobody can pay for.
    if (input.paymentMethod === "online" && !((await stablecoinAvailable()) || (await bankTransferAvailable()) || (await xlayerAvailableFor(c.get("user").id)) || (await stellarAvailableFor(c.get("user").id)))) {
      throw new HttpError(503, "Online payments aren't set up yet. Please contact us to order.");
    }
    const order = await placeOrder(c.get("user").id, input);
    return c.json(order, 201);
  })
  .get("/", async (c) => {
    const rows = await db.select().from(orders).where(eq(orders.customerId, c.get("user").id)).orderBy(desc(orders.createdAt)).limit(100);
    const items = await itemsWithImages(rows.map((r) => r.id));
    const reviewed = await reviewedBy(c.get("user").id);
    return c.json(
      rows.map(({ idempotencyKey: _k, ...o }) => {
        const mine = items.filter((i) => i.orderId === o.id);
        return { ...o, items: mine, reviewedProductIds: mine.map((i) => i.productId).filter((id): id is string => !!id && reviewed.has(id)) };
      }),
    );
  })
  .get("/:id", async (c) => {
    const user = c.get("user");
    const [owned] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.id, c.req.param("id")), eq(orders.customerId, user.id)));
    if (!owned) throw notFound("Order not found");
    return c.json(await loadOrderDetail(owned.id));
  })
  .post("/:id/cancel", async (c) => {
    return c.json(await cancelOrder(c.get("user"), c.req.param("id")));
  })
  /** The customer sends the details Sotechy asked for to send their refund (bank account, wallet or a note) */
  .post(
    "/:id/refunds/:refundId/details",
    zValidator(
      "json",
      z.object({
        bankName: z.string().trim().max(80).optional(),
        accountNumber: z.string().trim().regex(/^\d{10}$/, "Account numbers have 10 digits").optional(),
        accountName: z.string().trim().max(120).optional(),
        walletAddress: z.string().trim().min(20).max(120).optional(),
        network: z.string().trim().max(40).optional(),
        note: z.string().trim().max(1000).optional(),
      }),
    ),
    async (c) => {
      const user = c.get("user");
      const details = c.req.valid("json");
      const [row] = await db
        .select({ refund: schema.refunds })
        .from(schema.refunds)
        .innerJoin(orders, eq(orders.id, schema.refunds.orderId))
        .where(and(eq(schema.refunds.id, c.req.param("refundId")), eq(orders.id, c.req.param("id")), eq(orders.customerId, user.id)));
      if (!row) throw notFound("Refund not found");
      if (row.refund.status !== "needs_info") throw badRequest("We already have what we need for this refund");
      const need = row.refund.infoNeeded;
      if (need === "bank" && !(details.bankName && details.accountNumber && details.accountName)) throw badRequest("Add your bank, account number and account name");
      if (need === "crypto" && !(details.walletAddress && details.network)) throw badRequest("Add your wallet address and its network");
      if (need === "other" && !details.note) throw badRequest("Write us a short reply");
      // Back to staff, who send it with these details
      await db.update(schema.refunds).set({ customerDetails: details, customerRepliedAt: new Date(), status: "requested" }).where(eq(schema.refunds.id, row.refund.id));
      await audit(db, { actorId: user.id, action: "refund.details", entityType: "refund", entityId: row.refund.id, details: { kind: need } });
      return c.json(await loadOrderDetail(c.req.param("id")));
    },
  )
  /** Changes the tokens put towards an unpaid order before paying */
  .post("/:id/tokens", zValidator("json", z.object({ tokens: z.array(z.object({ ticker: z.string().min(1).max(12), amount: z.number().int().min(0).max(1_000_000_000) })).max(4) })), async (c) => {
    await setOrderTokens(c.get("user").id, c.req.param("id"), c.req.valid("json").tokens);
    return c.json(await loadOrderDetail(c.req.param("id")));
  })
  /** The customer collected a pickup order that was ready: it's delivered and confirmed, and the store's final payment is due */
  .post("/:id/picked-up", async (c) => {
    const user = c.get("user");
    const [o] = await db.select().from(orders).where(and(eq(orders.id, c.req.param("id")), eq(orders.customerId, user.id)));
    if (!o) throw notFound("Order not found");
    if (o.fulfilmentType !== "pickup") throw badRequest("This is a delivery order");
    if (o.status !== "ready_for_pickup") throw badRequest(o.status === "delivered" ? "This order is already collected" : "This order isn't ready for pickup yet");
    await db.update(orders).set({ customerConfirmedAt: new Date() }).where(eq(orders.id, o.id));
    await updateOrderStatus(user, o.id, "delivered", "Collected (confirmed by the customer)");
    await xlayerReceived(o.id);
    if (o.merchantId) {
      await finalDueNow(o.id);
      const [store] = await db.select({ ownerId: schema.merchants.ownerId }).from(schema.merchants).where(eq(schema.merchants.id, o.merchantId));
      if (store?.ownerId) sendPushLater([store.ownerId], { audience: "store", kind: "order", title: "Order collected", body: `The customer collected ${o.orderNumber}. Your final payment is on its way.`, data: { url: `/orders/${o.id}` } });
    }
    return c.json(await loadOrderDetail(o.id));
  })
  /** The customer got their order. The store's final payment falls due straight away. */
  .post("/:id/received", async (c) => {
    const user = c.get("user");
    const [o] = await db
      .update(orders)
      .set({ customerConfirmedAt: new Date() })
      .where(and(eq(orders.id, c.req.param("id")), eq(orders.customerId, user.id), eq(orders.status, "delivered"), sql`${orders.customerConfirmedAt} is null`))
      .returning();
    if (!o) {
      const [owned] = await db.select({ status: orders.status }).from(orders).where(and(eq(orders.id, c.req.param("id")), eq(orders.customerId, user.id)));
      if (!owned) throw notFound("Order not found");
      if (owned.status !== "delivered") throw badRequest("The store hasn't marked this order delivered yet");
    } else {
      await db.insert(schema.orderStatusHistory).values({ orderId: o.id, fromStatus: "delivered", toStatus: "delivered", note: "Customer confirmed they got it", changedBy: user.id });
      await xlayerReceived(o.id);
      if (o.merchantId) {
        await finalDueNow(o.id, !!o.customerIssueAt);
        const [store] = await db.select({ ownerId: schema.merchants.ownerId }).from(schema.merchants).where(eq(schema.merchants.id, o.merchantId));
        if (store?.ownerId) sendPushLater([store.ownerId], { audience: "store", kind: "order", title: "Delivery confirmed", body: `The customer got ${o.orderNumber}. Your final payment is on its way.`, data: { url: `/orders/${o.id}` } });
      }
    }
    return c.json(await loadOrderDetail(c.req.param("id")));
  })
  /** The store marked it delivered but the customer didn't get it: hold the final payment and tell Sotechy */
  .post("/:id/not-received", zValidator("json", z.object({ note: z.string().trim().max(300).optional() }).default({})), async (c) => {
    const user = c.get("user");
    const note = c.req.valid("json").note || null;
    const [o] = await db
      .update(orders)
      .set({ customerIssueAt: new Date(), customerIssueNote: note })
      .where(
        and(
          eq(orders.id, c.req.param("id")),
          eq(orders.customerId, user.id),
          // Delivered but not here, or waiting at the pickup point but not there
          inArray(orders.status, ["delivered", "ready_for_pickup"]),
          sql`${orders.customerConfirmedAt} is null`,
          sql`${orders.customerIssueAt} is null`,
        ),
      )
      .returning();
    if (!o) {
      const [owned] = await db.select({ status: orders.status }).from(orders).where(and(eq(orders.id, c.req.param("id")), eq(orders.customerId, user.id)));
      if (!owned) throw notFound("Order not found");
      if (owned.status !== "delivered" && owned.status !== "ready_for_pickup") throw badRequest("The store hasn't marked this order delivered yet");
    } else {
      const atPickup = o.status === "ready_for_pickup";
      const what = atPickup ? "Customer says it wasn't at the pickup location" : "Customer says they didn't get it";
      await db.insert(schema.orderStatusHistory).values({ orderId: o.id, fromStatus: o.status, toStatus: o.status, note: note ? `${what}: ${note}` : what, changedBy: user.id });
      await xlayerIssue(o.id);
      let storeName = "Sotechy";
      if (o.merchantId) {
        await holdFinal(o.id);
        const [store] = await db.select({ name: schema.merchants.name, ownerId: schema.merchants.ownerId }).from(schema.merchants).where(eq(schema.merchants.id, o.merchantId));
        storeName = store?.name ?? storeName;
        if (store?.ownerId)
          sendPushLater([store.ownerId], {
            audience: "store",
            kind: "order",
            title: atPickup ? "Not at the pickup location" : "Customer didn't get it",
            body: atPickup ? `The customer went for ${o.orderNumber} but it wasn't at the pickup location. Sotechy will be in touch.` : `The customer says ${o.orderNumber} hasn't reached them. Sotechy will be in touch.`,
            data: { url: `/orders/${o.id}` },
          });
      }
      const [me] = await db.select({ username: schema.users.username, fullName: schema.users.fullName, email: schema.users.email }).from(schema.users).where(eq(schema.users.id, user.id));
      const customer = me?.username ? `@${me.username}` : (me?.fullName ?? me?.email ?? "The customer");
      const admins = await db.select({ id: schema.users.id, email: schema.users.email, name: schema.users.fullName }).from(schema.users).where(eq(schema.users.role, "admin"));
      for (const a of admins) sendEmailLater(orderNotReceivedEmail(a.email, { name: a.name, store: storeName, orderNumber: o.orderNumber, customer, note: note ?? (atPickup ? "It wasn't at the pickup location" : null), orderId: o.id }));
    }
    return c.json(await loadOrderDetail(c.req.param("id")));
  });

import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db, schema } from "../db/client";
import { requireAuth, type AppEnv } from "../lib/auth";
import { badRequest, conflict, notFound } from "../lib/errors";
import { publicApiUrl } from "../env";
import { requireFeature } from "../services/features";
import { noRecipient, receiptFor, recipientFor, reviewBonus, sendTokens, walletFor } from "../services/tokens";
import { chatById, chatFor, chatsFor, postChatMessage, startNewChat, tellAdmins } from "../services/support-chat";
import { customerPulse } from "../services/pulse";
import { chainView } from "../services/chain-primary";
import { stellarHome } from "../services/stellar";
import { catalogQuery } from "./store";
import { compressImage } from "../lib/images";
import { referrerFor } from "../lib/identity";

const addressSchema = z.object({
  label: z.string().max(40).nullable().optional(),
  recipientName: z.string().min(1),
  phone: z.string().min(5),
  line1: z.string().min(1),
  line2: z.string().max(200).nullable().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  isDefault: z.boolean().optional(),
});

/** The store a follow points at, if it's open */
async function liveStore(slug: string) {
  const [store] = await db.select({ id: schema.merchants.id }).from(schema.merchants).where(and(eq(schema.merchants.slug, slug), eq(schema.merchants.status, "approved")));
  if (!store) throw notFound("Store not found");
  return store;
}

export const meRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  /** A photo for a review (JPG, PNG or WebP, up to 15 MB each; stored shrunk) */
  .post("/media", async (c) => {
    const body = await c.req.parseBody({ all: true });
    const files = [body.file].flat().filter((f): f is File => f instanceof File);
    if (!files.length) throw badRequest("Choose a photo to upload");
    const saved = [];
    for (const file of files.slice(0, 4)) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw badRequest("Use a JPG, PNG or WebP photo");
      if (file.size > 15 * 1024 * 1024) throw badRequest("That photo is too large (max 15 MB)");
      const img = await compressImage(Buffer.from(await file.arrayBuffer()), file.type, file.name.slice(0, 200));
      const [row] = await db
        .insert(schema.media)
        .values({ filename: img.filename, contentType: img.type, size: img.data.length, data: img.data, isPrivate: false, createdBy: c.get("user").id })
        .returning({ id: schema.media.id });
      saved.push({ id: row.id, url: `${publicApiUrl || new URL(c.req.url).origin}/media/${row.id}` });
    }
    return c.json(saved, 201);
  })
  /** Token balances (held and on the way), activity, and the wallet's address on the main chain */
  .get("/wallet", async (c) => {
    const wallet = await walletFor(c.get("user").id);
    const { links } = await chainView();
    // With a Stellar passkey wallet, that's their wallet: every link goes to Stellar
    const stellar = await stellarHome(c.get("user").id);
    if (stellar) {
      const txs = await stellar.tokenTxs(wallet.activity.map((a) => a.id));
      return c.json({
        ...wallet,
        address: stellar.address,
        addressUrl: stellar.addressUrl,
        contractUrl: null,
        network: "stellar",
        balances: wallet.balances.map((b) => ({ ...b, tokenUrl: stellar.tokenUrl(b.ticker, b.tokenId) })),
        // Older activity, from before the wallet, was put on it in one top-up: it links to the wallet itself
        activity: wallet.activity.map((a) => ({ ...a, txUrl: txs.get(a.id) ?? stellar.addressUrl })),
      });
    }
    return c.json({
      ...wallet,
      addressUrl: links.address(wallet.address),
      contractUrl: links.tokensContract,
      // Each store's token is one id on the multi-token contract
      balances: wallet.balances.map((b) => ({ ...b, tokenUrl: links.token(b.tokenId) })),
      activity: wallet.activity.map((a) => ({ ...a, txUrl: a.tx ? links.tx(a.tx) : null })),
    });
  })
  /** Who an @username or Sotechy wallet address is, shown before sending tokens: first name and last initial only */
  .get("/wallet/recipient", zValidator("query", z.object({ to: z.string().min(1).max(60) })), async (c) => {
    const to = c.req.valid("query").to;
    const found = await recipientFor(to);
    if (!found) throw notFound(noRecipient(to));
    const [first, ...rest] = (found.fullName ?? "").trim().split(/\s+/).filter(Boolean);
    return c.json({
      username: found.username,
      name: first ? `${first}${rest.length ? ` ${rest[rest.length - 1][0].toUpperCase()}.` : ""}` : null,
      avatarStyle: found.avatarStyle,
      seed: found.id,
      isYou: found.id === c.get("user").id,
    });
  })
  .post(
    "/wallet/send",
    zValidator("json", z.object({ to: z.string().min(1).max(60), ticker: z.string().min(1).max(12), amount: z.number().int().positive().max(1_000_000_000) })),
    async (c) => c.json(await sendTokens(c.get("user").id, c.req.valid("json"))),
  )
  /** The full receipt of a delivered order, and where it's recorded on chain */
  .get("/orders/:id/receipt", async (c) => {
    const r = await receiptFor(c.get("user").id, c.req.param("id"));
    if (!r) throw notFound("No receipt yet: it's issued when the order is delivered");
    const { links } = await chainView();
    const stellar = await stellarHome(c.get("user").id);
    if (stellar) {
      // Only ever Stellar for them; a receipt from before Stellar shows once it's written there too
      return c.json({ ...r, ...(await stellar.receipt(r.id, c.req.param("id"))) });
    }
    return c.json({
      ...r,
      txUrl: r.tx ? links.tx(r.tx) : null,
      nftUrl: links.receipt({ id: r.id, order: (r.content as { order?: string } | null)?.order }),
    });
  })
  /** Stores this account saved with the heart (their slugs) */
  .get("/favourite-stores", async (c) => {
    const rows = await db
      .select({ slug: schema.merchants.slug })
      .from(schema.storeFavourites)
      .innerJoin(schema.merchants, eq(schema.merchants.id, schema.storeFavourites.merchantId))
      .where(eq(schema.storeFavourites.userId, c.get("user").id));
    return c.json(rows.map((r) => r.slug));
  })
  .post("/favourite-stores/:slug", async (c) => {
    const store = await liveStore(c.req.param("slug"));
    await db.insert(schema.storeFavourites).values({ userId: c.get("user").id, merchantId: store.id }).onConflictDoNothing();
    return c.json({ favourite: true });
  })
  .delete("/favourite-stores/:slug", async (c) => {
    const store = await liveStore(c.req.param("slug"));
    await db.delete(schema.storeFavourites).where(and(eq(schema.storeFavourites.userId, c.get("user").id), eq(schema.storeFavourites.merchantId, store.id)));
    return c.json({ favourite: false });
  })
  /** Stores this account follows (their slugs) */
  .get("/follows", async (c) => {
    const rows = await db
      .select({ slug: schema.merchants.slug })
      .from(schema.storeFollows)
      .innerJoin(schema.merchants, eq(schema.merchants.id, schema.storeFollows.merchantId))
      .where(eq(schema.storeFollows.userId, c.get("user").id));
    return c.json(rows.map((r) => r.slug));
  })
  .post("/follows/:slug", async (c) => {
    const store = await liveStore(c.req.param("slug"));
    await db.insert(schema.storeFollows).values({ userId: c.get("user").id, merchantId: store.id }).onConflictDoNothing();
    return c.json({ following: true });
  })
  .delete("/follows/:slug", async (c) => {
    const store = await liveStore(c.req.param("slug"));
    await db.delete(schema.storeFollows).where(and(eq(schema.storeFollows.userId, c.get("user").id), eq(schema.storeFollows.merchantId, store.id)));
    return c.json({ following: false });
  })
  /** Messages from stores this account follows, newest first (last 60 days) */
  .get("/store-notices", async (c) => {
    const n = schema.storeNotices;
    const rows = await db
      .select({ id: n.id, title: n.title, body: n.body, createdAt: n.createdAt, storeSlug: schema.merchants.slug, storeName: schema.merchants.name, storeLogo: schema.merchants.logoUrl, productSlug: schema.products.slug })
      .from(n)
      .innerJoin(schema.storeFollows, and(eq(schema.storeFollows.merchantId, n.merchantId), eq(schema.storeFollows.userId, c.get("user").id)))
      .innerJoin(schema.merchants, eq(schema.merchants.id, n.merchantId))
      .leftJoin(schema.products, eq(schema.products.id, n.productId))
      .where(gte(n.createdAt, new Date(Date.now() - 60 * 86_400_000)))
      .orderBy(desc(n.createdAt))
      .limit(100);
    return c.json(rows);
  })
  /** This phone wants push notifications for the signed-in account */
  .post(
    "/push-devices",
    zValidator("json", z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[.+\]$/, "Not an Expo push token"), platform: z.enum(["android", "ios"]) })),
    async (c) => {
      const { token, platform } = c.req.valid("json");
      const userId = c.get("user").id;
      await db
        .insert(schema.pushDevices)
        .values({ token, platform, userId })
        .onConflictDoUpdate({ target: schema.pushDevices.token, set: { userId, platform, updatedAt: new Date() } });
      return c.json({ ok: true });
    },
  )
  /** Signing out on this phone: stop sending it this account's notifications */
  .delete("/push-devices", zValidator("json", z.object({ token: z.string() })), async (c) => {
    await db
      .delete(schema.pushDevices)
      .where(and(eq(schema.pushDevices.token, c.req.valid("json").token), eq(schema.pushDevices.userId, c.get("user").id)));
    return c.json({ ok: true });
  })
  .get("/wishlist", async (c) => {
    const saved = await db.select({ productId: schema.wishlists.productId }).from(schema.wishlists).where(eq(schema.wishlists.userId, c.get("user").id));
    if (saved.length === 0) return c.json([]);
    return c.json(await catalogQuery(inArray(schema.products.id, saved.map((s) => s.productId))));
  })
  .post("/wishlist/:productId", async (c) => {
    const userId = c.get("user").id;
    const productId = c.req.param("productId");
    const where = and(eq(schema.wishlists.userId, userId), eq(schema.wishlists.productId, productId));
    const [existing] = await db.select().from(schema.wishlists).where(where);
    if (existing) {
      await db.delete(schema.wishlists).where(where);
      return c.json({ saved: false });
    }
    await db.insert(schema.wishlists).values({ userId, productId });
    return c.json({ saved: true });
  })
  .get("/addresses", async (c) => {
    const rows = await db
      .select()
      .from(schema.addresses)
      .where(eq(schema.addresses.userId, c.get("user").id))
      .orderBy(desc(schema.addresses.isDefault), desc(schema.addresses.createdAt));
    return c.json(rows);
  })
  .post("/addresses", zValidator("json", addressSchema), async (c) => {
    const userId = c.get("user").id;
    const input = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      const existing = await tx.select({ id: schema.addresses.id }).from(schema.addresses).where(eq(schema.addresses.userId, userId)).limit(1);
      // The first address, or one explicitly marked default, becomes the default.
      const makeDefault = input.isDefault || existing.length === 0;
      if (makeDefault) await tx.update(schema.addresses).set({ isDefault: false }).where(eq(schema.addresses.userId, userId));
      const [r] = await tx.insert(schema.addresses).values({ ...input, isDefault: makeDefault, userId }).returning();
      return r;
    });
    return c.json(row, 201);
  })
  .patch("/addresses/:id", zValidator("json", addressSchema.partial()), async (c) => {
    const userId = c.get("user").id;
    const input = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      if (input.isDefault) await tx.update(schema.addresses).set({ isDefault: false }).where(eq(schema.addresses.userId, userId));
      const [r] = await tx
        .update(schema.addresses)
        .set(input)
        .where(and(eq(schema.addresses.id, c.req.param("id")), eq(schema.addresses.userId, userId)))
        .returning();
      return r;
    });
    if (!row) throw notFound("Address not found");
    return c.json(row);
  })
  .delete("/addresses/:id", async (c) => {
    await db.delete(schema.addresses).where(and(eq(schema.addresses.id, c.req.param("id")), eq(schema.addresses.userId, c.get("user").id)));
    return c.body(null, 204);
  })
  /** Create or update the signed-in customer's review of a product. */
  .post(
    "/reviews",
    zValidator(
      "json",
      z.object({
        productId: z.uuid(),
        rating: z.number().int().min(1).max(5),
        title: z.string().max(120).nullable().optional(),
        body: z.string().min(3).max(3000),
        /** Uploaded photo URLs (from /media); one earns the full review bonus */
        photos: z.array(z.string().url().max(500)).max(4).optional(),
      }),
    ),
    async (c) => {
      await requireFeature("reviews", "Reviews are turned off right now");
      const userId = c.get("user").id;
      const input = c.req.valid("json");
      const [product] = await db.select({ id: schema.products.id }).from(schema.products).where(eq(schema.products.id, input.productId));
      if (!product) throw notFound("Product not found");
      // Verified when the customer has a completed order with this product in it.
      const purchased = await db
        .select({ id: schema.orders.id })
        .from(schema.orders)
        .innerJoin(schema.orderItems, eq(schema.orderItems.orderId, schema.orders.id))
        .innerJoin(schema.productVariants, eq(schema.productVariants.id, schema.orderItems.variantId))
        .where(and(eq(schema.orders.customerId, userId), eq(schema.orders.status, "delivered"), eq(schema.productVariants.productId, input.productId)))
        .limit(1);
      const values = { rating: input.rating, title: input.title ?? null, body: input.body, photos: input.photos ?? [], verified: purchased.length > 0 };
      // One review per product per customer, and it's final once posted
      const [row] = await db
        .insert(schema.productReviews)
        .values({ ...values, productId: input.productId, userId })
        .onConflictDoNothing({ target: [schema.productReviews.productId, schema.productReviews.userId] })
        .returning();
      if (!row) throw conflict("You've already reviewed this product");
      // Reviewing something they had delivered earns a bonus in the store's token
      const bonus = row.verified ? await reviewBonus(userId, input.productId, row.photos.length > 0).catch(() => null) : null;
      return c.json({ ...row, bonus }, 201);
    },
  )
  /** The customer's notifications: orders, offers, support, tokens and account security */
  .get("/notifications", async (c) => {
    const n = schema.notifications;
    const items = await db
      .select({ id: n.id, kind: n.kind, title: n.title, body: n.body, url: n.url, readAt: n.readAt, createdAt: n.createdAt })
      .from(n)
      .where(and(eq(n.userId, c.get("user").id), eq(n.audience, "customer")))
      .orderBy(desc(n.createdAt))
      .limit(100);
    return c.json(items.map((x) => ({ ...x, readAt: x.readAt?.toISOString() ?? null, createdAt: x.createdAt.toISOString() })));
  })
  .post("/notifications/read", async (c) => {
    const n = schema.notifications;
    await db.update(n).set({ readAt: new Date() }).where(and(eq(n.userId, c.get("user").id), sql`${n.readAt} is null`));
    return c.json({ ok: true });
  })
  /** Invite friends: your code (your @username), who invited you, and the people who joined with your code */
  .get("/referrals", async (c) => {
    const u = schema.users;
    const [me] = await db.select({ username: u.username, referredById: u.referredById }).from(u).where(eq(u.id, c.get("user").id));
    const [inviter] = me?.referredById
      ? await db.select({ id: u.id, username: u.username, fullName: u.fullName, avatarStyle: u.avatarStyle }).from(u).where(eq(u.id, me.referredById))
      : [];
    const people = await db
      .select({ id: u.id, username: u.username, fullName: u.fullName, avatarStyle: u.avatarStyle, joinedAt: u.createdAt })
      .from(u)
      .where(eq(u.referredById, c.get("user").id))
      .orderBy(desc(u.createdAt))
      .limit(200);
    const ids = people.map((p) => p.id);
    const o = schema.orders;
    const [shoppers, owners] = ids.length
      ? await Promise.all([
          db
            .selectDistinct({ id: o.customerId })
            .from(o)
            .where(and(inArray(o.customerId, ids), inArray(o.status, ["paid", "processing", "ready_for_pickup", "dispatched", "delivered"]))),
          db.select({ id: schema.merchants.ownerId }).from(schema.merchants).where(inArray(schema.merchants.ownerId, ids)),
        ])
      : [[], []];
    const shopped = new Set(shoppers.map((r) => r.id));
    const hasStore = new Set(owners.map((r) => r.id));
    // First names only: the people you invited see your @username, you see theirs
    const shown = people.map((p) => ({ ...p, fullName: p.fullName?.trim().split(/\s+/)[0] ?? null, hasShopped: shopped.has(p.id), hasStore: hasStore.has(p.id) }));
    return c.json({
      code: me?.username ?? null,
      invitedBy: inviter ? { ...inviter, fullName: inviter.fullName?.trim().split(/\s+/)[0] ?? null } : null,
      people: shown,
      counts: { joined: shown.length, shopped: shown.filter((p) => p.hasShopped).length, stores: shown.filter((p) => p.hasStore).length },
    });
  })
  /** Who invited you, added after signing up (Google sign-ups, or skipped at the start). Once set, it stays. */
  .post("/referrer", zValidator("json", z.object({ code: z.string().trim().min(1).max(30) })), async (c) => {
    const userId = c.get("user").id;
    const u = schema.users;
    const [me] = await db.select({ referredById: u.referredById }).from(u).where(eq(u.id, userId));
    if (me?.referredById) throw conflict("You've already added who invited you");
    const referrerId = await referrerFor(c.req.valid("json").code, userId);
    if (!referrerId) throw badRequest("Enter the @username of whoever invited you");
    // Two people can't each be the other's inviter
    const [theirs] = await db.select({ referredById: u.referredById }).from(u).where(eq(u.id, referrerId));
    if (theirs?.referredById === userId) throw badRequest("You invited them, so they can't be the one who invited you");
    await db.update(u).set({ referredById: referrerId }).where(eq(u.id, userId));
    const [inviter] = await db.select({ id: u.id, username: u.username, fullName: u.fullName, avatarStyle: u.avatarStyle }).from(u).where(eq(u.id, referrerId));
    return c.json({ invitedBy: { ...inviter, fullName: inviter.fullName?.trim().split(/\s+/)[0] ?? null } });
  })
  /** Changes to this customer's orders, offers, chat or tokens, so open screens refresh by themselves */
  .get("/pulse", async (c) => c.json({ v: await customerPulse(c.get("user").id) }))
  /** The customer's live chat with Sotechy: their open conversation and its messages */
  .get("/support/chat", async (c) => c.json(await chatFor(c.get("user").id)))
  /** Past conversations, to read again; and starting a fresh one */
  .get("/support/chats", async (c) => c.json(await chatsFor(c.get("user").id)))
  .get("/support/chats/:id", async (c) => c.json(await chatById(c.get("user").id, c.req.param("id"))))
  .post("/support/chat/new", async (c) => c.json(await startNewChat(c.get("user").id)))
  .post(
    "/support/chat",
    zValidator(
      "json",
      z
        .object({ message: z.string().trim().max(2000).default(""), imageUrl: z.string().url().max(500).optional(), orderId: z.uuid().optional() })
        .refine((v) => v.message.length > 0 || !!v.imageUrl, "Write a message or add a photo"),
    ),
    async (c) => {
    const { message, orderId, imageUrl } = c.req.valid("json");
    await postChatMessage(c.get("user").id, message, orderId, imageUrl);
    return c.json(await chatFor(c.get("user").id), 201);
    },
  )
  .post(
    "/support",
    zValidator("json", z.object({ subject: z.string().min(3).max(150), message: z.string().min(5).max(5000), orderId: z.uuid().optional() })),
    async (c) => {
      const [ticket] = await db
        .insert(schema.supportTickets)
        .values({ ...c.req.valid("json"), customerId: c.get("user").id })
        .returning({ id: schema.supportTickets.id });
      const { subject, message } = c.req.valid("json");
      await tellAdmins(c.get("user").id, ticket.id, `${subject}: ${message}`, true, true);
      return c.json(ticket, 201);
    },
  );

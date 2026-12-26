// Stellar for shoppers: paying for an order with USDC (or any Stellar asset, converted on the way), and their own
// passkey wallet, which holds their store tokens. The pay and wallet pages live on the website and have no Sotechy
// session: the app opens them with a link token (services/stellar.ts).
import { zValidator } from "@hono/zod-validator";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db, schema } from "../db/client";
import { requireAuth, type AppEnv } from "../lib/auth";
import { badRequest, HttpError, notFound } from "../lib/errors";
import { requireFeature } from "../services/features";
import {
  deployWallet,
  openStellarPayment,
  paymentForStellarToken,
  receiptNftMetadata,
  savedStellar,
  sep7,
  stellarAvailableFor,
  STELLAR_EXPLORER,
  STELLAR_HORIZON,
  STELLAR_PASSPHRASE,
  STELLAR_RPC,
  syncWallet,
  USDC,
  userForWalletToken,
  walletBalances,
  walletFor as stellarWalletOf,
  walletLink,
  WALLET_WASM_HASH,
  WEBAUTHN_VERIFIER,
} from "../services/stellar";
import { walletAddress, walletFor } from "../services/tokens";

/** An order id as the app sends it */
const isUuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);

const storeName = async (merchantId: string | null) =>
  merchantId ? ((await db.select({ name: schema.merchants.name }).from(schema.merchants).where(eq(schema.merchants.id, merchantId)))[0]?.name ?? "a Sotechy store") : "Sotechy Shop";

export const stellarRoutes = new Hono<AppEnv>()
  /** Opens (or reuses) the order's Stellar payment and returns the pay page link */
  .post("/pay/initialize", requireAuth, zValidator("json", z.object({ orderId: z.uuid() })), async (c) => {
    await requireFeature("ordering", "Online ordering is paused right now");
    const user = c.get("user");
    if (!(await stellarAvailableFor(user.id))) throw new HttpError(503, "Paying with Stellar isn't available right now.");
    const { orderId } = c.req.valid("json");
    const [order] = await db.select().from(schema.orders).where(and(eq(schema.orders.id, orderId), eq(schema.orders.customerId, user.id)));
    if (!order) throw notFound("Order not found");
    if (order.status !== "pending_payment" || order.paymentMethod !== "online") throw badRequest("This order is not awaiting payment");
    const [payment] = await db.select().from(schema.payments).where(and(eq(schema.payments.orderId, orderId), eq(schema.payments.status, "pending")));
    if (!payment) throw badRequest("No pending payment for this order");
    const { saved, payUrl } = await openStellarPayment(order, payment);
    return c.json({ payUrl, amountUsdc: saved.amount, payBy: saved.payBy });
  })

  /** For the pay page: what to pay, where, and the memo that ties it to the order */
  .get("/pay/terms", zValidator("query", z.object({ t: z.string().min(10).max(300) })), async (c) => {
    const { payment, order } = await paymentForStellarToken(c.req.valid("query").t);
    const saved = savedStellar(payment.raw)!;
    const store = await storeName(order.merchantId);
    return c.json({
      orderNumber: order.orderNumber,
      store,
      naira: payment.amount,
      amountUsdc: saved.amount,
      destination: saved.destination,
      memo: saved.memo,
      payBy: saved.payBy,
      usdc: { code: USDC.getCode(), issuer: USDC.getIssuer() },
      network: { passphrase: STELLAR_PASSPHRASE, horizon: STELLAR_HORIZON },
      link: sep7(saved, store),
      paid: payment.status !== "pending",
      paidTx: saved.paidTx ? `${STELLAR_EXPLORER}/tx/${saved.paidTx}` : null,
      returnTo: `sotechy://order/${order.id}`,
    });
  })

  /** Where the app's Stellar payment is, while it waits */
  .get("/pay/status", requireAuth, async (c) => {
    const orderId = c.req.query("orderId");
    if (!isUuid(orderId)) throw badRequest("orderId is required");
    const [order] = await db.select({ status: schema.orders.status }).from(schema.orders).where(and(eq(schema.orders.id, orderId), eq(schema.orders.customerId, c.get("user").id)));
    if (!order) throw notFound("Order not found");
    return c.json({ orderStatus: order.status, paid: order.status !== "pending_payment" && order.status !== "payment_failed" && order.status !== "cancelled" });
  })

  /** The shopper's passkey wallet, if they have one, with their store tokens as Stellar has them */
  /** A receipt NFT's metadata (the contract's token_uri points here) */
  .get("/receipts/:id", async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id < 1) throw notFound("No such receipt");
    const meta = await receiptNftMetadata(id);
    if (!meta) throw notFound("No such receipt");
    c.header("Cache-Control", "public, max-age=60");
    return c.json(meta);
  })
  .get("/wallet", requireAuth, async (c) => {
    const user = c.get("user");
    const available = await stellarAvailableFor(user.id);
    const w = await stellarWalletOf(user.id);
    if (!w) return c.json({ available, wallet: null });
    const tokens = (await walletFor(user.id)).balances.map((b) => ({ tokenId: b.tokenId, ticker: b.ticker }));
    return c.json({
      available,
      wallet: { address: w.contractId, explorer: `${STELLAR_EXPLORER}/contract/${w.contractId}`, createdTx: w.deployTx, ready: !!w.syncedAt, tokens: await walletBalances(w.contractId, tokens) },
    });
  })

  /** A link to the website's wallet page, where the shopper makes their passkey wallet */
  .post("/wallet/link", requireAuth, async (c) => {
    const user = c.get("user");
    if (!(await stellarAvailableFor(user.id))) throw new HttpError(503, "Stellar wallets aren't available right now.");
    return c.json({ url: walletLink(user.id) });
  })

  /** For the wallet page: who it's for, and what smart-account-kit needs */
  .get("/wallet/session", zValidator("query", z.object({ t: z.string().min(10).max(300) })), async (c) => {
    const userId = userForWalletToken(c.req.valid("query").t);
    const [u] = await db.select({ name: schema.users.fullName, email: schema.users.email }).from(schema.users).where(eq(schema.users.id, userId));
    if (!u) throw notFound("Account not found");
    const w = await stellarWalletOf(userId);
    return c.json({
      name: u.name ?? "Sotechy shopper",
      userName: u.email ?? u.name ?? "Sotechy shopper",
      wallet: w ? { address: w.contractId, explorer: `${STELLAR_EXPLORER}/contract/${w.contractId}` } : null,
      kit: { rpcUrl: STELLAR_RPC, networkPassphrase: STELLAR_PASSPHRASE, accountWasmHash: WALLET_WASM_HASH, webauthnVerifierAddress: WEBAUTHN_VERIFIER },
      explorer: STELLAR_EXPLORER,
      returnTo: "sotechy://wallet",
    });
  })

  /** The wallet page sends the wallet smart-account-kit built; Sotechy puts it on Stellar and pays for it */
  .post(
    "/wallet/deploy",
    zValidator(
      "json",
      z.object({
        t: z.string().min(10).max(300),
        func: z.string().min(10).max(20_000),
        auth: z.array(z.string().max(20_000)).max(4),
        contractId: z.string().regex(/^C[A-Z2-7]{55}$/),
        credentialId: z.string().min(8).max(600),
      }),
    ),
    async (c) => {
      const { t, ...input } = c.req.valid("json");
      const userId = userForWalletToken(t);
      try {
        const tx = await deployWallet(userId, walletAddress(userId), input);
        // Their store tokens go on the wallet in the background (one transaction per store)
        const balances = (await walletFor(userId)).balances.map((b) => ({ tokenId: b.tokenId, ticker: b.ticker, amount: b.amount }));
        void syncWallet(userId, balances).catch((err) => console.error("Stellar wallet top-up failed", err));
        return c.json({ address: input.contractId, tx: `${STELLAR_EXPLORER}/tx/${tx}` });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        console.error("Stellar: putting a wallet on chain failed", err instanceof Error ? err.message : err);
        throw new HttpError(503, "We couldn't create your wallet just now. Please try again in a minute.");
      }
    },
  );

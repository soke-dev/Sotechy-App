// Sotechy on Stellar: the module in Sotechy's API (Hono + Drizzle + Postgres) that does everything on Stellar.
// - Receipts: a shopper with a passkey wallet gets each order's receipt as a soulbound NFT from Sotechy's receipt
//   contract (contracts/receipts), minted when it's paid and moved on with the order. Everyone else's receipt steps
//   are Sotechy transactions whose memo is the receipt's fingerprint (keccak256 of the full receipt).
// - Store tokens: each store's token is a Stellar asset issued by Sotechy's operator, through its built-in asset
//   contract. Holding it needs Sotechy's approval and Sotechy can claw it back, so tokens stay inside Sotechy: earned
//   on delivery onto the shopper's passkey wallet, clawed back when spent. A check every few minutes keeps each
//   wallet in step with Sotechy's ledger.
// - Passkey wallets: OpenZeppelin smart accounts, made on Sotechy's website with Face ID or a fingerprint; Sotechy
//   submits and pays for them, after checking the code is the expected account contract.
// - Payments: USDC to Sotechy's treasury from any Stellar wallet, or any asset converted to the exact USDC in the same
//   payment (a path payment). The order number is the memo; a watcher on Horizon matches it and confirms the order.
// Every write goes through one queue (chain_ops), so nothing is written twice and a failure is retried.
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, asc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import {
  Account,
  Address,
  Asset,
  AuthClawbackEnabledFlag,
  AuthRequiredFlag,
  AuthRevocableFlag,
  Contract,
  Horizon,
  Keypair,
  Memo,
  nativeToScVal,
  Networks,
  Operation,
  rpc,
  scValToNative,
  TransactionBuilder,
  xdr,
  type FeeBumpTransaction,
  type Transaction,
} from "@stellar/stellar-sdk";
import { db, schema } from "../db/client";
import { env } from "../env";
import { STAFF } from "../lib/auth";
import { badRequest, HttpError } from "../lib/errors";
import { MAX_TRIES } from "./queue";
import { getUsdRate } from "./fx";
import { getSetting } from "./settings";

const ops = schema.chainOps;
type Op = typeof ops.$inferSelect;

const mainnet = env.STELLAR_NETWORK === "mainnet";
export const STELLAR_PASSPHRASE = mainnet ? Networks.PUBLIC : Networks.TESTNET;
export const STELLAR_RPC = env.STELLAR_RPC_URL ?? (mainnet ? "https://mainnet.sorobanrpc.com" : "https://soroban-testnet.stellar.org");
export const STELLAR_HORIZON = env.STELLAR_HORIZON_URL ?? (mainnet ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
export const STELLAR_EXPLORER = `https://stellar.expert/explorer/${mainnet ? "public" : "testnet"}`;
/** Circle's USDC on Stellar (on testnet another issuer can stand in, STELLAR_TEST_USDC_ISSUER, for end-to-end tests) */
export const USDC = mainnet
  ? new Asset("USDC", "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN")
  : new Asset("USDC", env.STELLAR_TEST_USDC_ISSUER ?? "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
/** Passkey wallets: OpenZeppelin smart accounts (smart-account-kit 0.11, stellar-accounts 0.8) */
export const WALLET_WASM_HASH = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
/** The contract that checks passkey (WebAuthn) signatures for those wallets, on mainnet (stellar-accounts 0.8) */
export const WEBAUTHN_VERIFIER = "CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR";
/** Soulbound receipt NFTs on shoppers' passkey wallets (stellar/contracts/receipts) */
export const RECEIPTS_CONTRACT = env.STELLAR_RECEIPTS_CONTRACT ?? (mainnet ? "CDARZ7T7H7KLBEPLPGIOR4LZGUOYVI3YCR6ZBBGVTL6BDIA424LOQYOW" : null);
const RECEIPT_IMAGE = "https://sotechy.shop/brand/sotechy-icon-512.png";
/** The most Sotechy pays to put one passkey wallet on Stellar */
const MAX_WALLET_FEE_STROOPS = 15_000_000; // 1.5 XLM
/** Whole store tokens to the asset's units (7 decimals) */
const UNITS = 10_000_000n;

const operator = env.STELLAR_OPERATOR_SECRET ? Keypair.fromSecret(env.STELLAR_OPERATOR_SECRET) : null;
const treasury = env.STELLAR_TREASURY ?? null;
const writesAllowed = env.NODE_ENV === "production" || env.CHAIN_WRITES_IN_DEV === "true";
const horizon = new Horizon.Server(STELLAR_HORIZON);
const soroban = new rpc.Server(STELLAR_RPC);

/** Set up on this server: the operator's key and the treasury */
export const stellarOn = () => !!operator && !!treasury;
export const stellarOperator = () => operator?.publicKey() ?? null;
export const stellarTreasury = () => treasury;

export type StellarMode = "off" | "staff" | "everyone";
export async function stellarMode(): Promise<StellarMode> {
  const s = await getSetting<{ mode?: StellarMode }>("stellar");
  return s?.mode === "staff" || s?.mode === "everyone" ? s.mode : "off";
}

/** Whether this person sees Stellar at checkout and can make a passkey wallet: everyone, or Sotechy's team while it's tried */
export async function stellarAvailableFor(userId: string | null | undefined) {
  if (!stellarOn()) return false;
  const mode = await stellarMode();
  if (mode === "everyone") return true;
  if (mode !== "staff" || !userId) return false;
  const [u] = await db.select({ role: schema.users.role }).from(schema.users).where(eq(schema.users.id, userId));
  return !!u && STAFF.includes(u.role);
}

export const usdcText = (n: number) => n.toFixed(2);

// ---------------------------------------------------------------------------
// Sending: one transaction at a time, so the operator's sequence numbers never clash
// ---------------------------------------------------------------------------

let line: Promise<unknown> = Promise.resolve();
function inLine<T>(run: () => Promise<T>): Promise<T> {
  if (!operator) return Promise.reject(new HttpError(503, "Stellar isn't set up on this server"));
  if (!writesAllowed) return Promise.reject(new HttpError(503, "Stellar writes are off outside production (CHAIN_WRITES_IN_DEV)"));
  const next = line.then(run, run);
  line = next.catch(() => {});
  return next;
}

async function operatorAccount() {
  const a = await horizon.loadAccount(operator!.publicKey());
  return new Account(a.accountId(), a.sequenceNumber());
}

const builder = async (fee = "1000") => new TransactionBuilder(await operatorAccount(), { fee, networkPassphrase: STELLAR_PASSPHRASE }).setTimeout(120);

/** A classic transaction (no contract call), signed by the operator: returns its hash */
const sendClassic = (build: (b: TransactionBuilder) => TransactionBuilder) =>
  inLine(async () => {
    const tx = build(await builder()).build();
    tx.sign(operator!);
    const res = await horizon.submitTransaction(tx);
    return res.hash;
  });

/** A contract call (or deploy), simulated, signed by the operator and sent; returns its hash once it succeeds */
async function sendSoroban(op: xdr.Operation, maxFeeStroops = 5_000_000) {
  return inLine(async () => {
    const raw = (await builder()).addOperation(op).build();
    const tx = await soroban.prepareTransaction(raw);
    if (Number(tx.fee) > maxFeeStroops) throw new Error(`Stellar fee ${Number(tx.fee) / 1e7} XLM is over the ${maxFeeStroops / 1e7} XLM cap`);
    tx.sign(operator!);
    return submitAndWait(tx);
  });
}

async function submitAndWait(tx: Transaction | FeeBumpTransaction) {
  const sent = await soroban.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`Stellar refused the transaction: ${sent.errorResult ? sent.errorResult.toXDR("base64") : "error"}`);
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const got = await soroban.getTransaction(sent.hash);
    if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) return sent.hash;
    if (got.status === rpc.Api.GetTransactionStatus.FAILED) throw new Error(`Stellar transaction ${sent.hash} failed`);
  }
  throw new Error(`Stellar transaction ${sent.hash} wasn't confirmed in time`);
}

/** A read-only contract call, simulated */
async function view(contractId: string, method: string, ...args: xdr.ScVal[]) {
  const source = new Account(operator?.publicKey() ?? treasury!, "0");
  const tx = new TransactionBuilder(source, { fee: "100", networkPassphrase: STELLAR_PASSPHRASE }).addOperation(new Contract(contractId).call(method, ...args)).setTimeout(30).build();
  const sim = await soroban.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return sim.result ? scValToNative(sim.result.retval) : undefined;
}

// ---------------------------------------------------------------------------
// Setup: the operator issues store tokens that need its authorisation and can be clawed back
// ---------------------------------------------------------------------------

let issuerReady = false;
async function ensureIssuer() {
  if (issuerReady) return;
  const a = await horizon.loadAccount(operator!.publicKey());
  const f = a.flags;
  if (!f.auth_required || !f.auth_revocable || !f.auth_clawback_enabled) {
    await sendClassic((b) => b.addOperation(Operation.setOptions({ setFlags: (AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag) as never })));
  }
  issuerReady = true;
}

/** A store's token as a Stellar asset: its ticker (letters and digits, up to 12), issued by the operator */
export function storeAsset(ticker: string, tokenId: number) {
  const code = ticker.replace(/[^A-Za-z0-9]/g, "").slice(0, 12) || `STORE${tokenId}`.slice(0, 12);
  return new Asset(code, operator!.publicKey());
}

const sacReady = new Set<string>();
/** The asset's built-in contract, created the first time a wallet needs it (about 0.1 XLM) */
async function ensureAssetContract(asset: Asset) {
  const id = asset.contractId(STELLAR_PASSPHRASE);
  if (sacReady.has(id)) return id;
  // Asking it its name fails until it exists
  const exists = await view(id, "name").then(() => true, () => false);
  if (!exists) {
    await ensureIssuer();
    await sendSoroban(Operation.createStellarAssetContract({ asset }));
  }
  sacReady.add(id);
  return id;
}

const addr = (s: string) => new Address(s).toScVal();
const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });

async function mintTo(asset: Asset, wallet: string, whole: number) {
  const sac = await ensureAssetContract(asset);
  if (!(await view(sac, "authorized", addr(wallet)))) await sendSoroban(new Contract(sac).call("set_authorized", addr(wallet), nativeToScVal(true)));
  return sendSoroban(new Contract(sac).call("mint", addr(wallet), i128(BigInt(whole) * UNITS)));
}

async function clawFrom(asset: Asset, wallet: string, whole: number) {
  const sac = await ensureAssetContract(asset);
  return sendSoroban(new Contract(sac).call("clawback", addr(wallet), i128(BigInt(whole) * UNITS)));
}

// ---------------------------------------------------------------------------
// The queue: receipts and store tokens
// ---------------------------------------------------------------------------

async function markDone(op: Op, tx: string) {
  await db.update(ops).set({ stellarTx: tx, stellarAt: new Date(), stellarError: null }).where(eq(ops.id, op.id));
}

async function markFailed(op: Op, err: unknown) {
  const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
  await db.update(ops).set({ stellarError: message, stellarTries: sql`${ops.stellarTries} + 1` }).where(eq(ops.id, op.id));
  console.error(`Stellar write failed (op ${op.id})`, message);
}

/** The receipt NFT's status codes (the contract's PAID, SHIPPED, DELIVERED, REFUNDED) */
const STEP: Record<string, number> = { paid: 0, shipped: 1, delivered: 2, refunded: 3 };
const STEP_NAME = ["Paid", "On its way", "Delivered", "Refunded"];
const str = (s: string) => nativeToScVal(s, { type: "string" });
const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
const bytes32 = (hex: string) => xdr.ScVal.scvBytes(Buffer.from(hex, "hex"));

async function storeNameOf(tokenId: number) {
  if (tokenId === 1) return "Sotechy";
  const [m] = await db.select({ name: schema.merchants.name }).from(schema.merchants).where(eq(schema.merchants.tokenId, tokenId));
  return m?.name ?? "Sotechy";
}

/** Which order a queued receipt step is for, how far along it is, and who bought it */
async function stepOf(op: Op): Promise<{ order: string; step: number; buyer: unknown; store: string } | null> {
  if (op.kind === "receipt_step") {
    const step = STEP[String(op.data.status)];
    return step === undefined ? null : { order: String(op.data.order), step, buyer: op.data.to, store: String(op.data.storeName ?? "Sotechy") };
  }
  // The full receipt, written when the order is delivered
  const [r] = await db
    .select({ order: schema.orders.orderNumber })
    .from(schema.receipts)
    .innerJoin(schema.orders, eq(schema.orders.id, schema.receipts.orderId))
    .where(eq(schema.receipts.id, Number(op.data.receiptId)));
  return r ? { order: r.order, step: STEP.delivered, buyer: op.data.to, store: await storeNameOf(Number(op.data.store)) } : null;
}

/**
 * A shopper with a passkey wallet gets the receipt as a soulbound NFT, minted when the order is paid (or at whatever
 * step it's at when the wallet first sees it) and moved on with the order. Returns null when there's no NFT to write,
 * and the step is recorded by its fingerprint transaction instead.
 */
async function receiptNftStep(op: Op, fingerprint: string) {
  if (!RECEIPTS_CONTRACT) return null;
  const s = await stepOf(op);
  if (!s) return null;
  const c = new Contract(RECEIPTS_CONTRACT);
  const id = (await view(RECEIPTS_CONTRACT, "receipt_of_order", str(s.order))) as number | null | undefined;
  if (id !== undefined && id !== null) {
    const nft = (await view(RECEIPTS_CONTRACT, "receipt", u32(Number(id)))) as { status: number } | undefined;
    // The contract only moves forward, and nothing follows delivered or refunded
    if (!nft || nft.status >= STEP.delivered || s.step <= nft.status) return null;
    return sendSoroban(c.call("set_status", str(s.order), u32(s.step), bytes32(fingerprint)));
  }
  const w = await walletOf(s.buyer);
  if (!w || w.syncedAt! > op.createdAt) return null;
  return sendSoroban(c.call("mint", addr(w.contractId), str(s.order), str(s.store.slice(0, 64)), bytes32(fingerprint), u32(s.step)));
}

/** A receipt step: on the shopper's receipt NFT when they have a passkey wallet, and otherwise a transaction whose memo is its fingerprint */
async function recordReceipt(op: Op) {
  const fingerprint = String(op.data.fingerprint ?? "").replace(/^0x/, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(fingerprint)) return "n/a";
  const nft = await receiptNftStep(op, fingerprint);
  if (nft) return nft;
  // A sequence bump to 0 changes nothing: the transaction is there only to carry the memo
  return sendClassic((b) => b.addOperation(Operation.bumpSequence({ bumpTo: "0" })).addMemo(Memo.hash(fingerprint)));
}

type Wallet = typeof schema.stellarWallets.$inferSelect;
async function walletOf(sotechyAddress: unknown): Promise<Wallet | null> {
  if (!sotechyAddress) return null;
  const [w] = await db.select().from(schema.stellarWallets).where(eq(schema.stellarWallets.sotechyAddress, String(sotechyAddress)));
  // Changes from before the wallet's tokens were put on it are already in that first top-up
  return w?.syncedAt ? w : null;
}

async function tickerOf(tokenId: number) {
  if (tokenId === 1) return "SOTECHY";
  const [m] = await db.select({ ticker: schema.merchants.ticker }).from(schema.merchants).where(eq(schema.merchants.tokenId, tokenId));
  return m?.ticker ?? `STORE${tokenId}`;
}

/** A token change, as it affects shoppers with a passkey wallet (others keep theirs in Sotechy's own record) */
async function applyTokenChange(op: Op) {
  const tokenId = Number(op.data.tokenId);
  const amount = Number(op.data.amount);
  if (!(amount > 0)) return "n/a";
  const from = op.kind === "burn" || op.kind === "move" ? await walletOf(op.data.from) : null;
  const to = op.kind === "mint" || op.kind === "move" ? await walletOf(op.data.to) : null;
  const usable = (w: Wallet | null) => w && w.syncedAt! <= op.createdAt;
  if (!usable(from) && !usable(to)) return "n/a";
  const asset = storeAsset(await tickerOf(tokenId), tokenId);
  let tx = "n/a";
  if (usable(from)) tx = await clawFrom(asset, from!.contractId, amount);
  if (usable(to)) tx = await mintTo(asset, to!.contractId, amount);
  return tx;
}

async function writeOne(op: Op) {
  if (op.contract === "receipts" && (op.kind === "receipt" || op.kind === "receipt_step")) return recordReceipt(op);
  if (op.contract === "tokens" && (op.kind === "mint" || op.kind === "burn" || op.kind === "move")) return applyTokenChange(op);
  // A new store's token needs nothing until a wallet holds it; anything else isn't for Stellar
  return "n/a";
}

/** One pass, oldest first. A change that failed too often holds the rest until an admin tries it again. */
export async function writeStellarQueue(limit = 25) {
  const list = await db.select().from(ops).where(isNull(ops.stellarAt)).orderBy(asc(ops.id)).limit(limit);
  for (const op of list) {
    if (op.stellarTries >= MAX_TRIES) return;
    try {
      await markDone(op, await writeOne(op));
    } catch (err) {
      await markFailed(op, err);
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// Payments: USDC to the treasury, matched by memo
// ---------------------------------------------------------------------------

/** Saved on payments.raw while a Stellar payment is open, and after */
export interface SavedStellar {
  amount: string; // USDC, 2 decimals
  memo: string;
  destination: string;
  payBy: number;
  paidTx?: string;
}
export const savedStellar = (raw: unknown): SavedStellar | null => (raw as { stellar?: SavedStellar } | null)?.stellar ?? null;

const PAY_WINDOW_S = 60 * 60;

/** Opens (or reuses) the order's Stellar payment: the exact USDC at today's rate (rounded up to the cent) */
export async function openStellarPayment(order: typeof schema.orders.$inferSelect, payment: typeof schema.payments.$inferSelect) {
  const saved = savedStellar(payment.raw);
  const now = Math.floor(Date.now() / 1000);
  if (saved && saved.payBy > now + 10 * 60) return { saved, payUrl: payUrl(payment.id, saved.payBy) };
  const { rate } = await getUsdRate();
  const usd = Math.ceil((payment.amount / rate) * 100) / 100;
  const next: SavedStellar = { amount: usdcText(usd), memo: order.orderNumber.slice(0, 28), destination: treasury!, payBy: now + PAY_WINDOW_S };
  await db
    .update(schema.payments)
    .set({ provider: "stellar", raw: { ...(payment.raw as object | null), stellar: next } })
    .where(eq(schema.payments.id, payment.id));
  return { saved: next, payUrl: payUrl(payment.id, next.payBy) };
}

/** A Stellar payment link (SEP-7) for wallets that pay USDC directly */
export function sep7(saved: SavedStellar, store: string) {
  const q = new URLSearchParams({
    destination: saved.destination,
    amount: saved.amount,
    asset_code: USDC.getCode(),
    asset_issuer: USDC.getIssuer()!,
    memo: saved.memo,
    memo_type: "MEMO_TEXT",
    msg: `Sotechy order ${saved.memo} at ${store}`.slice(0, 300),
  });
  if (!mainnet) q.set("network_passphrase", STELLAR_PASSPHRASE);
  return `web+stellar:pay?${q.toString()}`;
}

// The pay and wallet pages have no Sotechy session: the app gives them a link token, valid for a while
const mac = (kind: string, id: string, exp: number) => createHmac("sha256", env.JWT_SECRET).update(`stellar:${kind}:${id}:${exp}`).digest("base64url");
const linkToken = (kind: string, id: string, exp: number) => `${id}.${exp}.${mac(kind, id, exp)}`;
function readToken(kind: string, token: string, expired: string) {
  const [id, expText, given] = token.split(".");
  const exp = Number(expText);
  const good = id && given && Number.isFinite(exp) && exp > Date.now() / 1000;
  const want = good ? Buffer.from(mac(kind, id, exp)) : Buffer.alloc(0);
  if (!good || want.length !== Buffer.from(given).length || !timingSafeEqual(want, Buffer.from(given))) throw new HttpError(403, expired);
  return id;
}
const payUrl = (paymentId: string, exp: number) => `${env.STELLAR_PAY_PAGE}?t=${linkToken("pay", paymentId, exp)}`;

/** The payment a pay-page link token is for, or a 403 */
export async function paymentForStellarToken(token: string) {
  const paymentId = readToken("pay", token, "This payment link has expired. Go back to the app and choose Stellar again.");
  const [row] = await db.select({ payment: schema.payments, order: schema.orders }).from(schema.payments).innerJoin(schema.orders, eq(schema.orders.id, schema.payments.orderId)).where(eq(schema.payments.id, paymentId));
  if (!row || !savedStellar(row.payment.raw)) throw new HttpError(404, "Payment not found");
  return row;
}

type Confirm = (paymentId: string, opts: { amountPaid: number; providerReference?: string; txHash?: string; provider?: string; raw?: unknown; verifiedBy: string | null; note?: string }) => Promise<unknown>;

/** Reads new USDC payments to the treasury (from where the last pass stopped) and settles the orders they're for */
export async function watchPayments(confirm: Confirm) {
  const state = await getSetting<{ cursor?: string }>("stellarCursor");
  let cursor = state?.cursor ?? "now";
  const page = await horizon.payments().forAccount(treasury!).cursor(cursor).order("asc").limit(50).join("transactions").call();
  for (const p of page.records as unknown as Record<string, any>[]) {
    cursor = p.paging_token;
    const usdc = p.asset_code === USDC.getCode() && p.asset_issuer === USDC.getIssuer();
    const toTreasury = p.to === treasury || p.account === treasury;
    if (!usdc || !toTreasury || !["payment", "path_payment_strict_receive", "path_payment_strict_send"].includes(p.type) || !p.transaction_successful) continue;
    // The SDK keeps the joined transaction as `transaction_attr` (`transaction` is a link to it)
    const txn = p.transaction_attr ?? (typeof p.transaction === "object" ? p.transaction : null);
    const memo = txn?.memo_type === "text" ? String(txn.memo) : null;
    if (!memo) continue;
    const [payment] = await db
      .select()
      .from(schema.payments)
      .where(and(eq(schema.payments.status, "pending"), sql`${schema.payments.raw}->'stellar'->>'memo' = ${memo}`));
    if (!payment) continue;
    const saved = savedStellar(payment.raw)!;
    const received = Number(p.amount);
    if (received + 0.005 < Number(saved.amount)) {
      await db
        .update(schema.payments)
        .set({ verificationNote: `Underpaid on Stellar (${p.transaction_hash}): received ${received} USDC of ${saved.amount}` })
        .where(eq(schema.payments.id, payment.id));
      continue;
    }
    await confirm(payment.id, {
      amountPaid: payment.amount,
      providerReference: p.transaction_hash,
      txHash: p.transaction_hash,
      provider: "stellar",
      raw: { ...(payment.raw as object), stellar: { ...saved, paidTx: p.transaction_hash } },
      verifiedBy: null,
      note: `Stellar · ${received} USDC${p.type === "payment" ? "" : ` (paid in ${p.source_asset_type === "native" ? "XLM" : (p.source_asset_code ?? "another asset")})`}`,
    });
  }
  // Saved as the newest record seen (or "now" on the very first pass, so old history isn't read)
  if (cursor === "now") {
    const latest = await horizon.payments().forAccount(treasury!).order("desc").limit(1).call();
    cursor = (latest.records[0] as unknown as { paging_token?: string })?.paging_token ?? "now";
  }
  await db
    .insert(schema.appSettings)
    .values({ key: "stellarCursor", value: { cursor } })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value: { cursor } } });
}

// ---------------------------------------------------------------------------
// Passkey wallets
// ---------------------------------------------------------------------------

export const walletLink = (userId: string) => `${env.STELLAR_WALLET_PAGE}?t=${linkToken("wallet", userId, Math.floor(Date.now() / 1000) + 30 * 60)}`;
export const userForWalletToken = (token: string) => readToken("wallet", token, "This link has expired. Open it again from the Sotechy app.");

export async function walletFor(userId: string) {
  const [w] = await db.select().from(schema.stellarWallets).where(eq(schema.stellarWallets.userId, userId));
  return w ?? null;
}

/**
 * Puts a shopper's new passkey wallet on Stellar, with Sotechy paying. The page sends what smart-account-kit built
 * (`createWallet` with autoSubmit off): a contract creation and its authorisation. Only a wallet of the expected code
 * is accepted, and only up to a fee cap.
 */
export async function deployWallet(userId: string, sotechyAddress: string, input: { func: string; auth: string[]; contractId: string; credentialId: string }) {
  if (await walletFor(userId)) throw badRequest("You already have a Stellar wallet");
  const func = xdr.HostFunction.fromXDR(input.func, "base64") as xdr.HostFunction;
  if (func.type !== "hostFunctionTypeCreateContractV2") throw badRequest("That isn't a wallet");
  const exec = func.createContractV2.executable;
  if (exec.type !== "contractExecutableWasm" || Buffer.from(exec.wasmHash.toBytes()).toString("hex") !== WALLET_WASM_HASH) throw badRequest("That wallet's code isn't one Sotechy supports");
  const auth = input.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, "base64"));
  const hash = await sendSoroban(Operation.invokeHostFunction({ func, auth }), MAX_WALLET_FEE_STROOPS);
  await db.insert(schema.stellarWallets).values({ userId, sotechyAddress, contractId: input.contractId, credentialId: input.credentialId, deployTx: hash });
  return hash;
}

/**
 * Puts the store tokens a shopper already has on their new wallet. From this moment on, the queue moves their
 * tokens on Stellar as they change (changes from before are in this top-up).
 */
export async function syncWallet(userId: string, balances: { tokenId: number; ticker: string; amount: number }[]) {
  const [w] = await db.update(schema.stellarWallets).set({ syncedAt: new Date() }).where(and(eq(schema.stellarWallets.userId, userId), isNull(schema.stellarWallets.syncedAt))).returning();
  if (!w) return;
  for (const b of balances) {
    if (b.amount <= 0) continue;
    try {
      await mintTo(storeAsset(b.ticker, b.tokenId), w.contractId, b.amount);
    } catch (err) {
      console.error(`Stellar: putting ${b.amount} ${b.ticker} on ${w.contractId} failed`, err instanceof Error ? err.message : err);
    }
  }
}

/** A wallet's store tokens as Stellar has them */
export async function walletBalances(contractId: string, tokens: { tokenId: number; ticker: string }[]) {
  const out: { tokenId: number; ticker: string; amount: number; contract: string }[] = [];
  for (const t of tokens) {
    const sac = storeAsset(t.ticker, t.tokenId).contractId(STELLAR_PASSPHRASE);
    const units = await view(sac, "balance", addr(contractId)).catch(() => 0n);
    out.push({ ...t, amount: Number(BigInt(units ?? 0) / UNITS), contract: sac });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The worker
// ---------------------------------------------------------------------------

/**
 * Puts each passkey wallet's store tokens right on Stellar: what Sotechy's ledger says the shopper holds, minted or
 * clawed back for any difference (a top-up that failed, say). Only runs while no token change is queued, so it never
 * races the queue.
 */
export async function reconcileStellarWallets() {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(ops).where(and(eq(ops.contract, "tokens"), isNull(ops.stellarAt)));
  if (n > 0) return;
  const te = schema.tokenEntries;
  const wallets = await db.select().from(schema.stellarWallets).where(isNotNull(schema.stellarWallets.syncedAt));
  for (const w of wallets) {
    const held = await db
      .select({ tokenId: te.tokenId, n: sql<number>`coalesce(sum(case when ${te.toUserId} = ${w.userId} then ${te.amount} else -${te.amount} end), 0)::bigint` })
      .from(te)
      .where(or(eq(te.toUserId, w.userId), eq(te.fromUserId, w.userId)))
      .groupBy(te.tokenId);
    for (const h of held) {
      const asset = storeAsset(await tickerOf(h.tokenId), h.tokenId);
      const sac = asset.contractId(STELLAR_PASSPHRASE);
      const onChain = Number(BigInt((await view(sac, "balance", addr(w.contractId)).catch(() => 0n)) ?? 0) / UNITS);
      const want = Math.max(0, Number(h.n));
      try {
        if (want > onChain) await mintTo(asset, w.contractId, want - onChain);
        else if (onChain > want) await clawFrom(asset, w.contractId, onChain - want);
      } catch (err) {
        console.error(`Stellar: setting ${asset.getCode()} on ${w.contractId} to ${want} failed`, err instanceof Error ? err.message : err);
      }
    }
  }
}

const RECONCILE_EVERY_MS = 3 * 60_000;
let lastReconcile = 0;
let busy = false;
export function startStellarWorker(confirm: Confirm) {
  if (!stellarOn()) {
    console.log("Stellar is off");
    return;
  }
  console.log(`Stellar ${env.STELLAR_NETWORK}: operator ${operator!.publicKey()}, treasury ${treasury}`);
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await watchPayments(confirm).catch((err) => console.error("Stellar payments watch failed", err instanceof Error ? err.message : err));
      if (writesAllowed) await writeStellarQueue();
      if (writesAllowed && Date.now() - lastReconcile > RECONCILE_EVERY_MS) {
        lastReconcile = Date.now();
        await reconcileStellarWallets().catch((err) => console.error("Stellar wallet check failed", err instanceof Error ? err.message : err));
      }
    } catch (err) {
      console.error("Stellar round failed", err);
    } finally {
      busy = false;
    }
  }, 8_000);
}

/** For Admin → Settings: whether it's set up, who sees it, and the operator's XLM (it pays every fee) */
// ---------------------------------------------------------------------------
// Admin: what's written, what's waiting, and putting old receipts on Stellar
// ---------------------------------------------------------------------------

const IS_HASH = sql`${ops.stellarTx} ~ '^[0-9a-f]{64}$'`;
const OLD_RECEIPT = and(eq(ops.contract, "receipts"), eq(ops.kind, "receipt"), eq(ops.stellarTx, "n/a"));

export async function stellarQueue() {
  const [q] = await db
    .select({
      done: sql<number>`(count(*) filter (where ${IS_HASH}))::int`,
      waiting: sql<number>`(count(*) filter (where ${ops.stellarAt} is null and ${ops.stellarTries} < ${MAX_TRIES}))::int`,
      stuck: sql<number>`(count(*) filter (where ${ops.stellarAt} is null and ${ops.stellarTries} >= ${MAX_TRIES}))::int`,
      receipts: sql<number>`(count(*) filter (where ${ops.contract} = 'receipts' and ${ops.kind} = 'receipt' and ${IS_HASH}))::int`,
      oldReceipts: sql<number>`(count(*) filter (where ${OLD_RECEIPT}))::int`,
      last: sql<string | null>`max(${ops.stellarAt}) filter (where ${IS_HASH})`,
    })
    .from(ops);
  const [e] = await db.select({ error: ops.stellarError }).from(ops).where(and(isNull(ops.stellarAt), isNotNull(ops.stellarError))).orderBy(asc(ops.id)).limit(1);
  return { ...q, last: q.last ? new Date(q.last).toISOString() : null, lastError: e?.error ?? null };
}

/** Receipts from before Stellar was switched on: queued so each gets its fingerprint transaction (about 0.00001 XLM each) */
export async function queueOldStellarReceipts() {
  const rows = await db.update(ops).set({ stellarTx: null, stellarAt: null, stellarTries: 0, stellarError: null }).where(OLD_RECEIPT).returning({ id: ops.id });
  return rows.length;
}

/** Lets writes that failed too often go again */
export async function retryStellar() {
  const rows = await db
    .update(ops)
    .set({ stellarTries: 0, stellarError: null })
    .where(and(isNull(ops.stellarAt), sql`${ops.stellarTries} >= ${MAX_TRIES}`))
    .returning({ id: ops.id });
  return rows.length;
}

/** An order's receipt NFT, if it has one */
export async function receiptNftOf(order: string) {
  if (!RECEIPTS_CONTRACT) return null;
  const id = (await view(RECEIPTS_CONTRACT, "receipt_of_order", str(order))) as number | null | undefined;
  if (id === undefined || id === null) return null;
  const r = (await view(RECEIPTS_CONTRACT, "receipt", u32(Number(id)))) as { owner: string; status: number; fingerprint: Uint8Array };
  return { id: Number(id), owner: r.owner, status: r.status, fingerprint: Buffer.from(r.fingerprint).toString("hex") };
}

/**
 * A shopper whose tokens are on their Stellar passkey wallet: that's their main wallet, so the app links to Stellar
 * for it, its tokens, their activity and their receipts. Null for everyone else.
 */
export async function stellarHome(userId: string) {
  if (!operator) return null;
  const [w] = await db.select().from(schema.stellarWallets).where(eq(schema.stellarWallets.userId, userId));
  if (!w?.syncedAt) return null;
  const issuer = operator.publicKey();
  const txUrl = (tx: string | null | undefined) => (tx && /^[0-9a-f]{64}$/.test(tx) ? `${STELLAR_EXPLORER}/tx/${tx}` : null);
  return {
    address: w.contractId,
    addressUrl: `${STELLAR_EXPLORER}/contract/${w.contractId}`,
    tokenUrl: (ticker: string, tokenId: number) => `${STELLAR_EXPLORER}/asset/${storeAsset(ticker, tokenId).getCode()}-${issuer}`,
    txUrl,
    /** The Stellar transactions for some token ledger entries, by entry id */
    async tokenTxs(entryIds: string[]) {
      if (!entryIds.length) return new Map<string, string>();
      const rows = await db
        .select({ sourceId: ops.sourceId, tx: ops.stellarTx })
        .from(ops)
        .where(and(eq(ops.contract, "tokens"), sql`${ops.sourceId} in (${sql.join(entryIds.map((id) => sql`${id}`), sql`, `)})`));
      return new Map(rows.flatMap((r) => (txUrl(r.tx) ? [[r.sourceId, txUrl(r.tx)!] as const] : [])));
    },
    /** A delivered order's receipt on Stellar: the delivered step, and the NFT's mint when it has one */
    async receipt(receiptId: number, orderId: string) {
      const steps = await db
        .select({ sourceId: ops.sourceId, tx: ops.stellarTx })
        .from(ops)
        .where(and(eq(ops.contract, "receipts"), sql`${ops.sourceId} in (${String(receiptId)}, ${`${orderId}:paid`})`));
      const delivered = txUrl(steps.find((s) => s.sourceId === String(receiptId))?.tx);
      const minted = txUrl(steps.find((s) => s.sourceId === `${orderId}:paid`)?.tx);
      return { txUrl: delivered, nftUrl: RECEIPTS_CONTRACT ? (minted ?? delivered) : null };
    },
  };
}

/** SEP-50 metadata for a receipt NFT (its token_uri) */
export async function receiptNftMetadata(tokenId: number) {
  if (!RECEIPTS_CONTRACT) return null;
  const r = (await view(RECEIPTS_CONTRACT, "receipt", u32(tokenId)).catch(() => undefined)) as
    | { owner: string; order: string; store: string; status: number; fingerprint: Uint8Array; issued_at: bigint; updated_at: bigint }
    | null
    | undefined;
  if (!r) return null;
  const fingerprint = Buffer.from(r.fingerprint).toString("hex");
  return {
    name: `Sotechy receipt ${r.order}`,
    description: `The receipt for order ${r.order} at ${r.store} on Sotechy. It can't be transferred, and its status moves with the order. The fingerprint is the keccak256 of the full receipt, so whoever holds the receipt can check it.`,
    image: RECEIPT_IMAGE,
    external_url: "https://sotechy.shop",
    attributes: [
      { trait_type: "Store", value: r.store },
      { trait_type: "Order", value: r.order },
      { trait_type: "Status", value: STEP_NAME[r.status] ?? String(r.status) },
      { trait_type: "Issued", value: new Date(Number(r.issued_at) * 1000).toISOString() },
      { trait_type: "Fingerprint", value: fingerprint },
    ],
    owner: r.owner,
  };
}

export async function stellarStatus() {
  const mode = await stellarMode();
  if (!operator) return { setUp: false, network: env.STELLAR_NETWORK, operator: null, treasury, xlm: null, wallets: 0, mode, explorer: STELLAR_EXPLORER };
  const xlm = await horizon
    .loadAccount(operator.publicKey())
    .then((a) => Number(a.balances.find((b) => b.asset_type === "native")?.balance ?? 0))
    .catch(() => null);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.stellarWallets);
  const nfts = RECEIPTS_CONTRACT ? Number((await view(RECEIPTS_CONTRACT, "total_supply").catch(() => null)) ?? 0) : null;
  return { setUp: stellarOn(), network: env.STELLAR_NETWORK, operator: operator.publicKey(), treasury, xlm, wallets: n, mode, explorer: STELLAR_EXPLORER, receiptsContract: RECEIPTS_CONTRACT, nfts };
}

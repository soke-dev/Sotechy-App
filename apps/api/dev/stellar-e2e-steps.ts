// The steps of `dev/stellar-e2e.mjs`, on Stellar testnet: real orders paid on Stellar, their receipts recorded on chain,
// and store tokens on a wallet as they're earned and sent.
import { and, eq, gt, isNull } from "drizzle-orm";
import { Asset, Horizon, Keypair, Memo, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { db, schema } from "../src/db/client";
import { confirmPayment, placeOrder, updateOrderStatus } from "../src/services/orders";
import { openStellarPayment, RECEIPTS_CONTRACT, receiptNftMetadata, receiptNftOf, savedStellar, sep7, storeAsset, syncWallet, USDC, walletBalances, watchPayments, writeStellarQueue } from "../src/services/stellar";
import { earning, sendTokens, walletAddress } from "../src/services/tokens";

const { appSettings, users, branches, products, productVariants, inventory, payments, orders, stellarWallets, chainOps } = schema;
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const payer = Keypair.fromSecret(process.env.E2E_PAYER_SECRET!);
const WALLET = process.env.E2E_WALLET!;

let failed = 0;
const check = (what: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "  ✓" : "  ✗"} ${what}${detail ? `  (${detail})` : ""}`);
  if (!ok) failed++;
};

async function pay(op: ReturnType<typeof Operation.payment>, memo: string) {
  const tx = new TransactionBuilder(await horizon.loadAccount(payer.publicKey()), { fee: "1000", networkPassphrase: Networks.TESTNET }).addOperation(op).addMemo(Memo.text(memo)).setTimeout(60).build();
  tx.sign(payer);
  return (await horizon.submitTransaction(tx)).hash;
}

/** The watcher reads the treasury's new payments; Horizon can take a few seconds to show one */
async function watchUntil(orderId: string, want: (status: string) => boolean) {
  for (let i = 0; i < 10; i++) {
    await watchPayments(confirmPayment);
    const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
    if (want(o.status)) return o;
    await new Promise((r) => setTimeout(r, 3000));
  }
  return (await db.select().from(orders).where(eq(orders.id, orderId)))[0];
}

async function main() {
  await db.insert(appSettings).values({ key: "stellar", value: { mode: "everyone" } }).onConflictDoUpdate({ target: appSettings.key, set: { value: { mode: "everyone" } } });
  const [admin] = await db.select().from(users).where(eq(users.role, "admin"));
  const actor = { id: admin.id, email: admin.email, role: admin.role, branchId: null };
  const [customer] = await db.insert(users).values({ email: `buyer-${Date.now()}@e2e.test`, fullName: "E2E Buyer", username: `buyer${Date.now() % 100000}` }).returning();
  const [friend] = await db.insert(users).values({ email: `friend-${Date.now()}@e2e.test`, fullName: "E2E Friend", username: `friend${Date.now() % 100000}` }).returning();
  const [stock] = await db
    .select({ variantId: productVariants.id, branchId: inventory.branchId })
    .from(inventory)
    .innerJoin(productVariants, eq(productVariants.id, inventory.variantId))
    .innerJoin(products, eq(products.id, productVariants.productId))
    .innerJoin(branches, eq(branches.id, inventory.branchId))
    .where(and(isNull(products.merchantId), eq(products.isPublished, true), eq(productVariants.isActive, true), gt(inventory.quantity, 3), eq(branches.isActive, true)))
    .orderBy(productVariants.price)
    .limit(1);
  const newOrder = async () => {
    const order = await placeOrder(customer.id, { items: [{ variantId: stock.variantId, quantity: 1 }], fulfilmentType: "pickup", branchId: stock.branchId, paymentMethod: "online", idempotencyKey: crypto.randomUUID() } as never);
    const [payment] = await db.select().from(payments).where(and(eq(payments.orderId, order.id), eq(payments.status, "pending")));
    const { saved, payUrl } = await openStellarPayment(order, payment);
    console.log(`  ${order.orderNumber}: ₦${payment.amount.toLocaleString("en-NG")} = ${saved.amount} USDC · ${payUrl.split("?")[0]}`);
    return { order, payment, saved };
  };

  // The shopper's wallet, from before they earn anything (a passkey wallet needs a phone, so a contract stands in)
  await db.insert(stellarWallets).values({ userId: customer.id, sotechyAddress: walletAddress(customer.id), contractId: WALLET, credentialId: "e2e" });
  await syncWallet(customer.id, []);
  // Changes from the wallet's start, a moment later
  await new Promise((r) => setTimeout(r, 1000));
  await watchPayments(confirmPayment); // starts the treasury cursor at "now"

  console.log("\n1. Pay with USDC, from a wallet app link");
  const a = await newOrder();
  check("the order's memo is its number", a.saved.memo === a.order.orderNumber);
  const link = sep7(a.saved, "Sotechy Shop");
  check("the wallet link asks for the exact USDC with the memo", link.startsWith("web+stellar:pay?") && link.includes(`amount=${a.saved.amount}`) && link.includes(`memo=${encodeURIComponent(a.saved.memo)}`));
  const txA = await pay(Operation.payment({ destination: a.saved.destination, asset: USDC, amount: a.saved.amount }), a.saved.memo);
  let o = await watchUntil(a.order.id, (s) => s === "paid");
  check("the watcher matched the payment and the order is paid", o.status === "paid", `${o.status} · tx ${txA}`);
  const [pa] = await db.select().from(payments).where(eq(payments.orderId, a.order.id));
  check("the payment records its Stellar transaction", pa.status === "confirmed" && savedStellar(pa.raw)?.paidTx === txA, pa.status);

  console.log("\n2. Pay with XLM, converted to the exact USDC on Stellar's exchange in the same payment");
  const b = await newOrder();
  const paths = await horizon.strictReceivePaths([Asset.native()], USDC, b.saved.amount).call();
  const best = paths.records[0];
  check("Stellar finds a way from XLM to the USDC", !!best, best ? `${best.source_amount} XLM` : "no path");
  if (best) {
    await pay(
      Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: (Number(best.source_amount) * 1.01).toFixed(7), destination: b.saved.destination, destAsset: USDC, destAmount: b.saved.amount, path: [] }),
      b.saved.memo,
    );
    o = await watchUntil(b.order.id, (s) => s === "paid");
    const [pb] = await db.select().from(payments).where(eq(payments.orderId, b.order.id));
    check("paid in XLM, the order is paid", o.status === "paid", o.status);
    check("the payment says it was paid in XLM", /paid in XLM/.test(pb.verificationNote ?? ""), pb.verificationNote ?? "");
  }

  console.log("\n3. Too little USDC: the order waits and staff see why");
  const c = await newOrder();
  await pay(Operation.payment({ destination: c.saved.destination, asset: USDC, amount: (Number(c.saved.amount) - 1).toFixed(2) }), c.saved.memo);
  o = await watchUntil(c.order.id, () => false);
  const [pc] = await db.select().from(payments).where(eq(payments.orderId, c.order.id));
  check("still waiting for payment", o.status === "pending_payment", o.status);
  check("noted as underpaid", /Underpaid on Stellar/.test(pc.verificationNote ?? ""), pc.verificationNote ?? "");

  console.log("\n4. Deliver the first order: receipts recorded, tokens on the wallet");
  const before = (await walletBalances(WALLET, [{ tokenId: 1, ticker: "SOTECHY" }]))[0].amount;
  await updateOrderStatus(actor as never, a.order.id, "processing");
  await updateOrderStatus(actor as never, a.order.id, "ready_for_pickup");
  await updateOrderStatus(actor as never, a.order.id, "delivered", "Collected");
  for (let i = 0; i < 6; i++) await writeStellarQueue(50);
  const left = await db.select().from(chainOps).where(isNull(chainOps.stellarAt));
  check("the queue is all written to Stellar", left.length === 0, left.map((x) => `${x.contract}/${x.kind}: ${x.stellarError ?? "waiting"}`).join("; "));
  const steps = await db.select().from(chainOps).where(eq(chainOps.contract, "receipts"));
  const written = steps.filter((s) => /^[0-9a-f]{64}$/.test(s.stellarTx ?? ""));
  check("every receipt step is a Stellar transaction", written.length === steps.length && steps.length >= 3, `${written.length} of ${steps.length}`);
  if (RECEIPTS_CONTRACT) {
    // The shopper has a passkey wallet, so the receipt is an NFT on it, moved on to delivered
    const nft = await receiptNftOf(a.order.orderNumber);
    const [full] = await db.select().from(schema.receipts).where(eq(schema.receipts.orderId, a.order.id));
    check("the receipt is an NFT on the shopper's wallet", nft?.owner === WALLET, JSON.stringify(nft));
    check("the NFT says delivered, with the full receipt's fingerprint", nft?.status === 2 && nft.fingerprint === full.fingerprint.replace(/^0x/, "").toLowerCase());
    const meta = nft ? await receiptNftMetadata(nft.id) : null;
    check("its metadata names the order and status", !!meta?.name.includes(a.order.orderNumber) && meta.attributes.some((x) => x.value === "Delivered"), meta?.name ?? "");
  } else {
    let memoOk = true;
    for (const s of written) {
      const tx = await horizon.transactions().transaction(s.stellarTx!).call();
      if (Buffer.from(tx.memo ?? "", "base64").toString("hex") !== String(s.data.fingerprint).replace(/^0x/, "")) memoOk = false;
    }
    check("each one's memo is that receipt's fingerprint", memoOk);
  }
  const [oa] = await db.select().from(orders).where(eq(orders.id, a.order.id));
  const earned = earning(oa);
  let bal = (await walletBalances(WALLET, [{ tokenId: 1, ticker: "SOTECHY" }]))[0];
  check("the $SOTECHY earned is on the wallet", bal.amount - before === earned, `${bal.amount} of ${earned} · ${storeAsset("SOTECHY", 1).contractId(Networks.TESTNET)}`);

  console.log("\n5. Send some to a friend without a wallet: Sotechy claws them back off Stellar");
  await sendTokens(customer.id, { to: friend.username!, ticker: "SOTECHY", amount: 100 });
  for (let i = 0; i < 3; i++) await writeStellarQueue(50);
  bal = (await walletBalances(WALLET, [{ tokenId: 1, ticker: "SOTECHY" }]))[0];
  check("the wallet holds 100 fewer", bal.amount - before === earned - 100, `${bal.amount}`);

  console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

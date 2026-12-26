// Sotechy on Stellar, end to end on testnet, in one run. Nothing to set up: every account is new and funded by
// Friendbot. Run it with `npm install && npm run demo` in this folder.
//
//   1. A receipt NFT contract (contracts/receipts), deployed fresh
//   2. A store token: a Stellar asset only Sotechy-approved wallets can hold, which Sotechy can claw back
//   3. A shopper's wallet earns the token on delivery, then spends some
//   4. Their order's receipt as a soulbound NFT that moves paid → shipped → delivered, checked against the full receipt
//   5. A receipt for a shopper without a wallet: a transaction whose memo is the receipt's fingerprint
//   6. Paying for an order in USDC, and in XLM converted to the exact USDC in the same payment
import { readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { keccak_256 } from "@noble/hashes/sha3";
import {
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
} from "@stellar/stellar-sdk";

const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const soroban = new rpc.Server("https://soroban-testnet.stellar.org");
const PASS = Networks.TESTNET;
const EXPLORER = "https://stellar.expert/explorer/testnet";
const UNITS = 10_000_000n;
const [PAID, SHIPPED, DELIVERED] = [0, 1, 2];

const operator = Keypair.random(); // Sotechy: issues store tokens, admin of the receipt contract, pays every fee
const treasury = Keypair.random(); // where shoppers' USDC goes
const shopper = Keypair.random(); // a shopper paying from their own wallet app
const usdcIssuer = Keypair.random(); // testnet has no Circle USDC to hand out, so a test issuer stands in

const step = (n, title) => console.log(`\n${n}. ${title}`);
const ok = (what, detail = "") => console.log(`   ✓ ${what}${detail ? `  ${detail}` : ""}`);
const txLink = (hash) => `${EXPLORER}/tx/${hash}`;
let failed = 0;
const check = (what, pass, detail = "") => {
  console.log(`   ${pass ? "✓" : "✗"} ${what}${detail ? `  (${detail})` : ""}`);
  if (!pass) failed++;
};

const fund = (kp) => fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`).then((r) => r.ok || Promise.reject(new Error("Friendbot refused")));

/** A classic transaction, signed by one account */
async function classic(signer, ops, memo) {
  const b = new TransactionBuilder(await horizon.loadAccount(signer.publicKey()), { fee: "1000", networkPassphrase: PASS }).setTimeout(60);
  for (const op of ops) b.addOperation(op);
  if (memo) b.addMemo(memo);
  const tx = b.build();
  tx.sign(signer);
  return (await horizon.submitTransaction(tx)).hash;
}

/** A contract call (or deploy) by the operator: simulated, signed, sent and waited for */
async function invoke(op) {
  const raw = new TransactionBuilder(await soroban.getAccount(operator.publicKey()), { fee: "1000", networkPassphrase: PASS }).addOperation(op).setTimeout(60).build();
  const tx = await soroban.prepareTransaction(raw);
  tx.sign(operator);
  const sent = await soroban.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`Refused: ${sent.errorResult?.toXDR("base64")}`);
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const got = await soroban.getTransaction(sent.hash);
    if (got.status === "SUCCESS") return { hash: sent.hash, value: got.returnValue ? scValToNative(got.returnValue) : undefined, fee: Number(tx.fee) / 1e7 };
    if (got.status === "FAILED") throw new Error(`Transaction ${sent.hash} failed`);
  }
  throw new Error(`Transaction ${sent.hash} wasn't confirmed in time`);
}

/** A read-only contract call */
async function view(contractId, method, ...args) {
  const tx = new TransactionBuilder(await soroban.getAccount(operator.publicKey()), { fee: "100", networkPassphrase: PASS }).addOperation(new Contract(contractId).call(method, ...args)).setTimeout(30).build();
  const sim = await soroban.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return sim.result ? scValToNative(sim.result.retval) : undefined;
}

const addr = (s) => new Address(s).toScVal();
const str = (s) => nativeToScVal(s, { type: "string" });
const u32 = (n) => nativeToScVal(n, { type: "u32" });
const i128 = (n) => nativeToScVal(n, { type: "i128" });
const bytes = (hex) => xdr.ScVal.scvBytes(Buffer.from(hex, "hex"));

/** keccak256 of a receipt with its keys in a fixed order, so anyone holding it can recompute the fingerprint */
function fingerprint(receipt) {
  const canonical = (v) =>
    Array.isArray(v)
      ? `[${v.map(canonical).join(",")}]`
      : v && typeof v === "object"
        ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`
        : JSON.stringify(v);
  return Buffer.from(keccak_256(canonical(receipt))).toString("hex");
}

/** Deploys a contract from an uploaded wasm, the operator as deployer */
async function deploy(wasmHash, args) {
  const { value, hash } = await invoke(Operation.createCustomContract({ address: new Address(operator.publicKey()), wasmHash, salt: randomBytes(32), constructorArgs: args }));
  return { id: value, hash };
}

async function main() {
  console.log("Sotechy on Stellar: a testnet run of everything Sotechy does on Stellar\n");
  console.log("Funding new testnet accounts with Friendbot…");
  await Promise.all([operator, treasury, shopper, usdcIssuer].map(fund));

  step(1, "The receipt NFT contract");
  const wasm = readFileSync(new URL("./receipts.wasm", import.meta.url));
  const upload = await invoke(Operation.uploadContractWasm({ wasm }));
  // Stellar names uploaded code by its SHA-256; this build matches the one on mainnet
  const wasmHash = createHash("sha256").update(wasm).digest();
  ok(`Code hash ${wasmHash.toString("hex")}`);
  ok(`Uploaded the contract (${wasm.length} bytes)`, txLink(upload.hash));
  const receipts = await deploy(wasmHash, [addr(operator.publicKey()), str("https://api.sotechy.shop/stellar/receipts/")]);
  ok(`Deployed ${receipts.id}`, `${EXPLORER}/contract/${receipts.id}`);
  check("its name and symbol", (await view(receipts.id, "name")) === "Sotechy Receipts" && (await view(receipts.id, "symbol")) === "SOTRCPT");

  // In the app this is the shopper's passkey wallet, an OpenZeppelin smart account made with Face ID or a
  // fingerprint (that needs a phone). Any contract address can hold Stellar assets and NFTs, so a second
  // receipt contract stands in for it here.
  const wallet = (await deploy(wasmHash, [addr(operator.publicKey()), str("x/")])).id;
  ok(`A contract address stands in for the shopper's passkey wallet: ${wallet}`);

  step(2, "A store token: a Stellar asset that stays inside Sotechy");
  const flags = await classic(operator, [Operation.setOptions({ setFlags: AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag })]);
  ok("The issuer requires approval to hold its tokens, and can revoke and claw back", txLink(flags));
  const token = new Asset("SOTECHY", operator.publicKey());
  const sac = await invoke(Operation.createStellarAssetContract({ asset: token }));
  const tokenId = token.contractId(PASS);
  ok(`$SOTECHY's asset contract ${tokenId}`, txLink(sac.hash));

  step(3, "The shopper's order is delivered: they earn $SOTECHY on their wallet, then spend some");
  const approve = await invoke(new Contract(tokenId).call("set_authorized", addr(wallet), nativeToScVal(true)));
  ok("Sotechy approves the wallet to hold $SOTECHY", txLink(approve.hash));
  const mint = await invoke(new Contract(tokenId).call("mint", addr(wallet), i128(12_000n * UNITS)));
  ok("12,000 $SOTECHY minted to the wallet", txLink(mint.hash));
  check("the wallet holds 12,000", BigInt(await view(tokenId, "balance", addr(wallet))) === 12_000n * UNITS);
  const spend = await invoke(new Contract(tokenId).call("clawback", addr(wallet), i128(2_500n * UNITS)));
  ok("They spend 2,500 at checkout: Sotechy claws them back", txLink(spend.hash));
  check("the wallet holds 9,500", BigInt(await view(tokenId, "balance", addr(wallet))) === 9_500n * UNITS);
  // The receipt contract's address has never been approved, so it can't be given any
  const blocked = await invoke(new Contract(tokenId).call("mint", addr(receipts.id), i128(1n * UNITS))).then(() => false, () => true);
  check("a holder Sotechy hasn't approved can't receive it", blocked);

  step(4, "The order's receipt: a soulbound NFT on the shopper's wallet, moving with the order");
  const order = `SOT-${Math.floor(Math.random() * 90000) + 10000}`;
  const atPayment = { order, store: "Sotechy", items: [{ name: "Hisense 55\" 4K Smart TV", qty: 1, unitPrice: 485000 }], total: 485000, status: "paid", salt: randomBytes(16).toString("hex") };
  const minted = await invoke(new Contract(receipts.id).call("mint", addr(wallet), str(order), str("Sotechy"), bytes(fingerprint(atPayment)), u32(PAID)));
  ok(`Paid: receipt NFT #${minted.value} minted to the wallet`, txLink(minted.hash));
  const shipped = await invoke(new Contract(receipts.id).call("set_status", str(order), u32(SHIPPED), xdr.ScVal.scvVoid()));
  ok("Shipped", txLink(shipped.hash));
  const delivered_receipt = { ...atPayment, status: "delivered", deliveredAt: new Date().toISOString() };
  const finalPrint = fingerprint(delivered_receipt);
  const delivered = await invoke(new Contract(receipts.id).call("set_status", str(order), u32(DELIVERED), bytes(finalPrint)));
  ok("Delivered, with the full receipt's fingerprint", txLink(delivered.hash));
  const nft = await view(receipts.id, "receipt", u32(minted.value));
  check("owned by the shopper's wallet", nft.owner === wallet);
  check("status is delivered", nft.status === DELIVERED);
  check("the full receipt checks out", (await view(receipts.id, "verify", u32(minted.value), bytes(finalPrint))) === true);
  check("a changed receipt doesn't", (await view(receipts.id, "verify", u32(minted.value), bytes(fingerprint({ ...delivered_receipt, total: 1 })))) === false);
  check("its metadata URI", (await view(receipts.id, "token_uri", u32(minted.value))) === `https://api.sotechy.shop/stellar/receipts/${minted.value}`);
  check("the wallet holds 1 receipt", (await view(receipts.id, "balance", addr(wallet))) === 1);
  const backwards = await invoke(new Contract(receipts.id).call("set_status", str(order), u32(SHIPPED), xdr.ScVal.scvVoid())).then(() => false, () => true);
  check("a delivered receipt can't move backwards", backwards);

  step(5, "A shopper without a wallet: their receipt's fingerprint, as a transaction memo");
  const plain = { order: `SOT-${Math.floor(Math.random() * 90000) + 10000}`, store: "Sotechy", total: 189000, status: "delivered", salt: randomBytes(16).toString("hex") };
  const memoTx = await classic(operator, [Operation.bumpSequence({ bumpTo: "0" })], Memo.hash(fingerprint(plain)));
  const onChain = await horizon.transactions().transaction(memoTx).call();
  check("the memo is the receipt's fingerprint", Buffer.from(onChain.memo, "base64").toString("hex") === fingerprint(plain), txLink(memoTx));

  step(6, "Paying for an order: USDC, or XLM converted to the exact USDC in the same payment");
  const USDC = new Asset("USDC", usdcIssuer.publicKey());
  await classic(treasury, [Operation.changeTrust({ asset: USDC })]);
  await classic(shopper, [Operation.changeTrust({ asset: USDC })]);
  await classic(usdcIssuer, [Operation.payment({ destination: shopper.publicKey(), asset: USDC, amount: "100" }), Operation.manageSellOffer({ selling: USDC, buying: Asset.native(), amount: "1000", price: "5" })]);
  const paid = await classic(shopper, [Operation.payment({ destination: treasury.publicKey(), asset: USDC, amount: "7.75" })], Memo.text(order));
  ok(`7.75 USDC to the treasury, memo ${order} (how Sotechy matches it to the order)`, txLink(paid));
  const paths = await horizon.strictReceivePaths([Asset.native()], USDC, "7.75").call();
  const best = paths.records[0];
  check("Stellar finds a way from XLM to the USDC", !!best, best ? `${best.source_amount} XLM` : "");
  const pathPay = await classic(
    shopper,
    [Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: (Number(best.source_amount) * 1.01).toFixed(7), destination: treasury.publicKey(), destAsset: USDC, destAmount: "7.75", path: best.path.map((p) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code, p.asset_issuer))) })],
    Memo.text(`${order}-2`),
  );
  const t = await horizon.loadAccount(treasury.publicKey());
  check("paid in XLM, the treasury got exactly 15.50 USDC in all", t.balances.find((b) => b.asset_code === "USDC")?.balance === "15.5000000", txLink(pathPay));

  console.log(failed ? `\n${failed} check(s) failed` : "\nEverything checks out.");
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// Checks the Stellar pieces Sotechy uses, on testnet: issuer rules, a store token's built-in contract, authorising and
// minting to a contract wallet, clawing back, and a receipt recorded as a memo transaction.
// STELLAR_TEST_SECRET=S... node dev/stellar-onchain-check.mjs <holder C... address>
import { Account, Address, Asset, AuthClawbackEnabledFlag, AuthRequiredFlag, AuthRevocableFlag, Contract, Horizon, Keypair, Memo, nativeToScVal, Networks, Operation, rpc, scValToNative, TransactionBuilder } from "@stellar/stellar-sdk";
const kp = Keypair.fromSecret(process.env.STELLAR_TEST_SECRET);
const holder = process.argv[2];
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const soroban = new rpc.Server("https://soroban-testnet.stellar.org");
const NET = Networks.TESTNET;
const xlm = async () => Number((await horizon.loadAccount(kp.publicKey())).balances.find((b) => b.asset_type === "native").balance);
const acct = async () => { const a = await horizon.loadAccount(kp.publicKey()); return new Account(a.accountId(), a.sequenceNumber()); };
const builder = async () => new TransactionBuilder(await acct(), { fee: "1000", networkPassphrase: NET }).setTimeout(120);
async function soro(op) {
  const tx = await soroban.prepareTransaction((await builder()).addOperation(op).build());
  tx.sign(kp);
  const sent = await soroban.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error("refused " + sent.errorResult?.toXDR("base64"));
  for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 2000)); const g = await soroban.getTransaction(sent.hash); if (g.status === "SUCCESS") return { hash: sent.hash, fee: Number(tx.fee) / 1e7 }; if (g.status === "FAILED") throw new Error("failed " + sent.hash); }
}
async function view(id, method, ...args) {
  const tx = new TransactionBuilder(new Account(kp.publicKey(), "0"), { fee: "100", networkPassphrase: NET }).addOperation(new Contract(id).call(method, ...args)).setTimeout(30).build();
  const sim = await soroban.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return scValToNative(sim.result.retval);
}
let start = await xlm();
const a = await horizon.loadAccount(kp.publicKey());
if (!a.flags.auth_required || !a.flags.auth_clawback_enabled) {
  const tx = (await builder()).addOperation(Operation.setOptions({ setFlags: AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag })).build(); tx.sign(kp); await horizon.submitTransaction(tx);
  console.log("issuer rules set");
}
const asset = new Asset("TESTSTORE", kp.publicKey());
const sac = asset.contractId(NET);
const exists = await view(sac, "name").then(() => true, () => false);
if (!exists) { const r = await soro(Operation.createStellarAssetContract({ asset })); console.log("store token contract", sac, "fee", r.fee); }
const who = new Address(holder).toScVal();
if (!(await view(sac, "authorized", who))) { const r = await soro(new Contract(sac).call("set_authorized", who, nativeToScVal(true))); console.log("authorised, fee", r.fee); }
const r1 = await soro(new Contract(sac).call("mint", who, nativeToScVal(572000n * 10_000_000n, { type: "i128" }))); console.log("mint 572,000, fee", r1.fee);
const r2 = await soro(new Contract(sac).call("clawback", who, nativeToScVal(2000n * 10_000_000n, { type: "i128" }))); console.log("clawback 2,000, fee", r2.fee);
console.log("balance", Number(BigInt(await view(sac, "balance", who)) / 10_000_000n));
const fp = "9f3c4a00000000000000000000000000000000000000000000000000007b20e2";
const rt = (await builder()).addOperation(Operation.bumpSequence({ bumpTo: "0" })).addMemo(Memo.hash(fp)).build(); rt.sign(kp);
const rr = await horizon.submitTransaction(rt); console.log("receipt tx", rr.hash, "fee", Number(rr.fee_charged) / 1e7);
const memo = (await horizon.transactions().transaction(rr.hash).call()).memo; console.log("memo on chain (base64)", memo, "=", Buffer.from(memo, "base64").toString("hex") === fp ? "matches" : "DIFFERS");
console.log("spent", (start - (await xlm())).toFixed(5), "XLM");

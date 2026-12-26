// End-to-end check of Sotechy on Stellar, on Stellar testnet, with a fresh throwaway database:
// paying with USDC and with XLM (converted on Stellar's exchange), an underpayment, receipts recorded on chain, and
// store tokens on a wallet. Testnet has no Circle USDC to hand out, so a test issuer's "USDC" stands in for it.
//
//   STELLAR_TEST_OPERATOR_SECRET=S… STELLAR_TEST_TREASURY_SECRET=S… STELLAR_TEST_ISSUER_SECRET=S… \
//   STELLAR_TEST_WALLET=C… node dev/stellar-e2e.mjs
// The wallet is any contract address on testnet (it stands in for a passkey wallet, which needs a phone to make).
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { Asset, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const need = (k) => process.env[k] || (console.error(`${k} is required`), process.exit(1));
const operator = Keypair.fromSecret(need("STELLAR_TEST_OPERATOR_SECRET"));
const treasury = Keypair.fromSecret(need("STELLAR_TEST_TREASURY_SECRET"));
const issuer = Keypair.fromSecret(need("STELLAR_TEST_ISSUER_SECRET"));
const wallet = need("STELLAR_TEST_WALLET");
const payer = Keypair.random();
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const USDC = new Asset("USDC", issuer.publicKey());

async function submit(signer, ...ops) {
  const tx = new TransactionBuilder(await horizon.loadAccount(signer.publicKey()), { fee: "1000", networkPassphrase: Networks.TESTNET }).setTimeout(60);
  for (const op of ops) tx.addOperation(op);
  const built = tx.build();
  built.sign(signer);
  return horizon.submitTransaction(built);
}

console.log("Setting up testnet: a payer with test USDC and XLM, the treasury's USDC trustline, and an XLM → USDC offer");
await fetch(`https://friendbot.stellar.org?addr=${payer.publicKey()}`);
const t = await horizon.loadAccount(treasury.publicKey());
if (!t.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === issuer.publicKey())) await submit(treasury, Operation.changeTrust({ asset: USDC }));
await submit(payer, Operation.changeTrust({ asset: USDC }));
await submit(issuer, Operation.payment({ destination: payer.publicKey(), asset: USDC, amount: "200" }));
// The issuer sells test USDC for XLM at 5 XLM each, so XLM can be converted on the way
await submit(issuer, Operation.manageSellOffer({ selling: USDC, buying: Asset.native(), amount: "1000", price: "5" }));

const apiDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const DB_PORT = 5435;
const dir = mkdtempSync(join(tmpdir(), "sotechy-stellar-e2e-"));
const db = await PGlite.create(dir);
const server = new PGLiteSocketServer({ db, port: DB_PORT, host: "127.0.0.1" });
await server.start();

const env = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  NODE_ENV: "development",
  DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${DB_PORT}/postgres`,
  DATABASE_POOL_MAX: "1",
  JWT_SECRET: "stellar-e2e-secret-not-for-production",
  SEED_ADMIN_EMAIL: "admin@e2e.test",
  SEED_ADMIN_PASSWORD: "password123",
  SEED_DEMO_PRODUCTS: "true",
  STELLAR_NETWORK: "testnet",
  STELLAR_OPERATOR_SECRET: operator.secret(),
  STELLAR_TREASURY: treasury.publicKey(),
  STELLAR_TEST_USDC_ISSUER: issuer.publicKey(),
  CHAIN_WRITES_IN_DEV: "true",
  E2E_PAYER_SECRET: payer.secret(),
  E2E_WALLET: wallet,
  // Optional: a receipt NFT contract on testnet whose admin is the operator
  ...(process.env.STELLAR_TEST_RECEIPTS_CONTRACT && { STELLAR_RECEIPTS_CONTRACT: process.env.STELLAR_TEST_RECEIPTS_CONTRACT }),
  // Nothing else may reach a real chain
  BASE_RPC_URL: "http://127.0.0.1:9",
  MONAD_RPC_URL: "http://127.0.0.1:9",
  XLAYER_RPC_URL: "http://127.0.0.1:9",
};

const tsxCli = fileURLToPath(import.meta.resolve("tsx/cli"));
const run = (args) =>
  new Promise((resolve, reject) =>
    spawn(process.execPath, [tsxCli, ...args], { cwd: apiDir, env, stdio: "inherit" }).on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${args[0]} exited ${code}`)))),
  );

let code = 0;
try {
  await run(["src/db/migrate.ts"]);
  await run(["src/db/seed.ts"]);
  await run(["dev/stellar-e2e-steps.ts"]);
} catch (err) {
  console.error(err.message);
  code = 1;
} finally {
  await server.stop();
  await db.close();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(code);

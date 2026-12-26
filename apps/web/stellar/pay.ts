// sotechy.shop/pay/stellar: pay for a Sotechy order on Stellar. Two ways:
// - Scan or tap the payment link (SEP-7) in a wallet app like Lobstr: it pays the exact USDC with the order's memo.
// - Connect a wallet (Varial, xBull, Albedo, Hana, Lobstr…) and pay with USDC, XLM or any asset you hold: anything
//   but USDC converts on Stellar's exchange in the same transaction (a path payment), so Sotechy gets the exact USDC.
// Sotechy's server watches its treasury and marks the order paid when a payment with the memo arrives.
// Built into public/pay/stellar.js by stellar/build.mjs.
import { Asset, Horizon, Memo, Operation, TransactionBuilder, type Networks } from "@stellar/stellar-sdk";
import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { defaultModules } from "@creit.tech/stellar-wallets-kit/modules/utils";
import QRCode from "qrcode";

// The ?api= override is for local testing only, so a link cannot point this page at another server
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const API = (LOCAL && new URLSearchParams(location.search).get("api")) || "https://api.sotechy.shop";
const token = new URLSearchParams(location.search).get("t") || "";
const $ = (id: string) => document.getElementById(id)!;
const show = (id: string, on = true) => ($(id).hidden = !on);

type Terms = {
  orderNumber: string;
  store: string;
  naira: number;
  amountUsdc: string;
  destination: string;
  memo: string;
  payBy: number;
  usdc: { code: string; issuer: string };
  network: { passphrase: string; horizon: string };
  link: string;
  paid: boolean;
  paidTx: string | null;
  returnTo: string;
};
type Option = { label: string; asset: Asset; amount: string; path: Asset[] };

let terms: Terms;
let horizon: Horizon.Server;
let address = "";
let options: Option[] = [];

function problem(text: string) {
  show("loading", false);
  $("problem").textContent = text;
  show("problem");
}

async function api<T>(path: string): Promise<T> {
  const res = await fetch(API + path);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "Something went wrong. Please try again.");
  return body as T;
}

const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");
const assetOf = (r: { asset_type: string; asset_code?: string; asset_issuer?: string }) => (r.asset_type === "native" ? Asset.native() : new Asset(r.asset_code!, r.asset_issuer!));
const nameOf = (a: Asset) => (a.isNative() ? "XLM" : a.getCode());
const usdc = () => new Asset(terms.usdc.code, terms.usdc.issuer);

function done() {
  show("pay", false);
  show("done");
  $("doneText").textContent = `${terms.store} has your order ${terms.orderNumber}.`;
  ($("back") as HTMLAnchorElement).href = terms.returnTo;
  const link = $("txLink") as HTMLAnchorElement;
  if (terms.paidTx) link.href = terms.paidTx;
  show("txLink", !!terms.paidTx);
}

/** Until the treasury watcher marks the order paid */
async function watch() {
  for (;;) {
    await new Promise((r) => setTimeout(r, 5000));
    try {
      terms = await api<Terms>(`/stellar/pay/terms?t=${encodeURIComponent(token)}`);
      if (terms.paid) return done();
    } catch {
      /* try again */
    }
  }
}

function tick() {
  const left = Math.max(0, terms.payBy - Math.floor(Date.now() / 1000));
  $("timeLeft").textContent = left > 0 ? `This price holds for ${Math.floor(left / 60)} more minutes.` : "The time to pay ran out. Go back to the app and choose Stellar again.";
}

async function copy(text: string, button: HTMLElement) {
  await navigator.clipboard.writeText(text).catch(() => {});
  const was = button.textContent;
  button.textContent = "Copied";
  setTimeout(() => (button.textContent = was), 1500);
}

/** What each asset the wallet holds would cost, converted to the exact USDC */
async function quote() {
  const account = await horizon.loadAccount(address);
  const want = terms.amountUsdc;
  const found = new Map<string, Option>();
  const held = account.balances.filter((b) => Number(b.balance) > 0);
  if (held.some((b) => b.asset_type !== "native" && "asset_code" in b && b.asset_code === terms.usdc.code && b.asset_issuer === terms.usdc.issuer && Number(b.balance) >= Number(want))) {
    found.set("USDC", { label: "USDC", asset: usdc(), amount: want, path: [] });
  }
  const paths = await horizon.strictReceivePaths(address, usdc(), want).call();
  for (const p of paths.records) {
    const a = assetOf({ asset_type: p.source_asset_type, asset_code: p.source_asset_code, asset_issuer: p.source_asset_issuer });
    const key = a.isNative() ? "XLM" : `${a.getCode()}:${a.getIssuer()}`;
    if (key === `USDC:${terms.usdc.issuer}`) continue;
    // 1% room for the price to move before it lands
    const amount = (Number(p.source_amount) * 1.01).toFixed(7);
    const bal = held.find((b) => (b.asset_type === "native" ? a.isNative() : "asset_code" in b && b.asset_code === a.getCode() && b.asset_issuer === a.getIssuer()));
    if (!bal || Number(bal.balance) < Number(amount)) continue;
    const prev = found.get(key);
    if (!prev || Number(amount) < Number(prev.amount)) found.set(key, { label: nameOf(a), asset: a, amount, path: p.path.map(assetOf) });
  }
  options = [...found.values()];
  const list = $("options");
  list.innerHTML = "";
  if (!options.length) {
    list.innerHTML = `<p class="muted">This wallet doesn't hold enough of anything that converts to ${want} USDC on Stellar right now.</p>`;
    return;
  }
  options.forEach((o, i) => {
    const b = document.createElement("button");
    b.className = i === 0 ? "" : "light";
    b.textContent = o.asset.isNative() || o.label !== "USDC" ? `Pay ${Number(o.amount).toLocaleString("en", { maximumFractionDigits: 4 })} ${o.label}` : `Pay ${want} USDC`;
    b.onclick = () => pay(o, b);
    list.appendChild(b);
  });
}

async function pay(o: Option, button: HTMLButtonElement) {
  button.disabled = true;
  $("payNote").hidden = true;
  try {
    const account = await horizon.loadAccount(address);
    const op =
      o.label === "USDC" && o.path.length === 0 && !o.asset.isNative() && o.asset.getIssuer() === terms.usdc.issuer
        ? Operation.payment({ destination: terms.destination, asset: usdc(), amount: terms.amountUsdc })
        : Operation.pathPaymentStrictReceive({ sendAsset: o.asset, sendMax: o.amount, destination: terms.destination, destAsset: usdc(), destAmount: terms.amountUsdc, path: o.path });
    const tx = new TransactionBuilder(account, { fee: "10000", networkPassphrase: terms.network.passphrase }).addOperation(op).addMemo(Memo.text(terms.memo)).setTimeout(180).build();
    const { signedTxXdr } = await StellarWalletsKit.signTransaction(tx.toXDR(), { networkPassphrase: terms.network.passphrase, address });
    const res = await horizon.submitTransaction(TransactionBuilder.fromXDR(signedTxXdr, terms.network.passphrase));
    button.textContent = "Paid. Confirming with Sotechy…";
    terms.paidTx = null;
    console.log("Stellar payment", res.hash);
  } catch (err) {
    button.disabled = false;
    const e = err as { response?: { data?: { extras?: { result_codes?: unknown } } }; message?: string };
    const codes = e.response?.data?.extras?.result_codes;
    $("payNote").textContent = codes ? `Stellar didn't take the payment (${JSON.stringify(codes)}). The price may have moved: try again.` : e.message || "The payment didn't go through.";
    $("payNote").hidden = false;
  }
}

async function connect() {
  const button = $("connect") as HTMLButtonElement;
  button.disabled = true;
  try {
    StellarWalletsKit.init({ modules: defaultModules(), network: terms.network.passphrase as Networks });
    ({ address } = await StellarWalletsKit.authModal());
    $("who").textContent = `${address.slice(0, 4)}…${address.slice(-4)}`;
    show("connect", false);
    show("connected");
    await quote();
  } catch (err) {
    button.disabled = false;
    $("payNote").textContent = (err as Error).message || "Couldn't connect that wallet.";
    $("payNote").hidden = false;
  }
}

async function start() {
  if (!token) return problem("This payment link is incomplete. Go back to the app and choose Stellar again.");
  try {
    terms = await api<Terms>(`/stellar/pay/terms?t=${encodeURIComponent(token)}`);
  } catch (err) {
    return problem((err as Error).message);
  }
  horizon = new Horizon.Server(terms.network.horizon);
  show("loading", false);
  if (terms.paid) return done();
  $("order").textContent = `Order ${terms.orderNumber} · ${terms.store}`;
  $("amount").textContent = `${terms.amountUsdc} USDC`;
  $("naira").textContent = naira(terms.naira);
  $("dest").textContent = terms.destination;
  $("memo").textContent = terms.memo;
  $("amt").textContent = `${terms.amountUsdc} USDC`;
  ($("openWallet") as HTMLAnchorElement).href = terms.link;
  await QRCode.toCanvas($("qr") as HTMLCanvasElement, terms.link, { width: 220, margin: 1, color: { dark: "#17120E", light: "#FFFFFF" } });
  $("copyDest").onclick = () => copy(terms.destination, $("copyDest"));
  $("copyMemo").onclick = () => copy(terms.memo, $("copyMemo"));
  $("connect").onclick = connect;
  show("pay");
  tick();
  setInterval(tick, 30_000);
  void watch();
}

void start();

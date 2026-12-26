// sotechy.shop/wallet/stellar: a shopper makes their own Stellar wallet with a passkey (Face ID, a fingerprint or
// the phone's screen lock). No seed phrase and no XLM needed: smart-account-kit builds the wallet (an OpenZeppelin
// smart account whose signer is the passkey), and Sotechy's server puts it on Stellar and pays for it. Their store
// tokens then live on the wallet. Built into public/wallet/stellar.js by stellar/build.mjs.
import { SmartAccountKit } from "smart-account-kit";

// The ?api= override is for local testing only, so a link cannot point this page at another server
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const API = (LOCAL && new URLSearchParams(location.search).get("api")) || "https://api.sotechy.shop";
const token = new URLSearchParams(location.search).get("t") || "";
const $ = (id: string) => document.getElementById(id)!;
const show = (id: string, on = true) => ($(id).hidden = !on);

type Session = {
  name: string;
  userName: string;
  wallet: { address: string; explorer: string } | null;
  kit: { rpcUrl: string; networkPassphrase: string; accountWasmHash: string; webauthnVerifierAddress: string };
  explorer: string;
  returnTo: string;
};
let session: Session;

function problem(text: string) {
  show("loading", false);
  $("problem").textContent = text;
  show("problem");
}

function ready(address: string, explorer: string, tx?: string) {
  show("create", false);
  show("have");
  $("address").textContent = address;
  ($("explorer") as HTMLAnchorElement).href = explorer;
  ($("back") as HTMLAnchorElement).href = session.returnTo;
  if (tx) {
    ($("tx") as HTMLAnchorElement).href = tx;
    show("tx");
  }
}

async function create() {
  const button = $("make") as HTMLButtonElement;
  button.disabled = true;
  button.textContent = "Waiting for your passkey…";
  $("note").hidden = true;
  try {
    const kit = new SmartAccountKit({ ...session.kit, rpId: location.hostname, rpName: "Sotechy" });
    const made = await kit.createWallet("Sotechy", session.userName, { autoSubmit: false });
    if (!made.relayerPayload) throw new Error("The wallet couldn't be prepared. Please try again.");
    button.textContent = "Creating your wallet on Stellar…";
    const res = await fetch(`${API}/stellar/wallet/deploy`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ t: token, func: made.relayerPayload.func, auth: made.relayerPayload.auth, contractId: made.contractId, credentialId: made.credentialId }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || "We couldn't create your wallet just now. Please try again.");
    ready(made.contractId, `${session.explorer}/contract/${made.contractId}`, body.tx);
  } catch (err) {
    button.disabled = false;
    button.textContent = "Create my wallet";
    const msg = (err as Error).message || "";
    $("note").textContent = /NotAllowed|abort|cancel/i.test(msg) ? "The passkey wasn't created. Tap the button to try again." : msg;
    $("note").hidden = false;
  }
}

async function start() {
  if (!token) return problem("This link is incomplete. Open it again from the Sotechy app.");
  if (!window.PublicKeyCredential) return problem("This browser can't make passkeys. Open the link in Safari or Chrome.");
  try {
    const res = await fetch(`${API}/stellar/wallet/session?t=${encodeURIComponent(token)}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Something went wrong.");
    session = body;
  } catch (err) {
    return problem((err as Error).message);
  }
  show("loading", false);
  $("hello").textContent = `Hi ${session.name.split(" ")[0]},`;
  show("main");
  if (session.wallet) return ready(session.wallet.address, session.wallet.explorer);
  $("make").onclick = create;
}

void start();

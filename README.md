<div align="center">
  <img src="apps/admin/public/brand/sotechy-icon-512.png" alt="Sotechy" width="80" />
  <h1>Sotechy × X Layer</h1>
  <p><strong>The tokenized marketplace of verified stores, on X Layer: pay in USDT, earn store tokens, keep your receipt as an NFT, and let TapeOut circuits decide when your money moves.</strong></p>
  <p>
    Live on the <a href="https://apps.apple.com/ng/app/sotechy/id6829889326">App Store</a>, Google Play and the <a href="https://sotechy.shop">web</a>
  </p>
  <p>
    Built for the <strong>X Layer Build X</strong> hackathon (TapeOut) ·
    <a href="https://sotechy.shop">sotechy.shop</a>
  </p>
</div>

---

> **This branch is our X Layer Build X entry.** It holds the whole Sotechy app, plus everything that runs on X Layer in [`xlayer/`](xlayer). **Status: live on X Layer mainnet.** Built for Build X, November to December 2026. The [Status](#status) table says what works today, and [Deployments](#deployments-x-layer-mainnet-chain-196) lists every address.

Sotechy is a marketplace of verified stores in Nigeria, live on the App Store, Google Play and the web. Every store has its own reward token, and every order gets a receipt. Buying online there runs on low trust: buyers pay strangers and hope the order arrives, and stores fear buyers who say it never did. This project brings Sotechy's checkout, rewards and receipts onto X Layer, and puts TapeOut circuits in charge of the money between buyer and store.

## What's on X Layer

### 🛡️ TapeOut decides when the money moves
A buyer's payment isn't sent to the store. It waits in the Sotechy escrow contract, and **TapeOut circuits decide what happens to it**:

- **Delivered** (the buyer confirms, or the store shipped and the confirm window passed with no complaint): the store is paid.
- **Not shipped in time**, or the store cancels: the buyer gets the money back.
- **A dispute is open**: the money stays put until it's resolved.

The escrow does exactly what the circuits answer. Nobody, Sotechy included, can move the money any other way, and anyone can read the circuits on chain and check the rules.

### 🌍 Pay with any token, settled to the escrow (powered by NEAR Intents)
A buyer can pay with almost any token on almost any chain: SOL, BTC, ETH, TRX, USDC on Solana and more. NEAR Intents swaps it into the order's exact USDT on X Layer and delivers it to a pay-in address Sotechy holds for that one order. That address signs the same permit a wallet buyer would, and Sotechy puts the USDT in the escrow, so the circuits treat the order like any other. A refund goes back through NEAR Intents as the token the buyer paid with, to the refund address they gave.

### 🪙 Store tokens on X Layer
Every Sotechy store has its own token, one token id per store on a single multi-token contract (`SotechyTokens`). Shoppers earn a store's token when an order is delivered, send it to friends by username, and spend it at the store.

Every token change from every Sotechy order (earned, spent, sent, or taken back on a refund) is written to X Layer, however the order was paid, and Sotechy pays the gas. An order the circuits refund was never delivered, so it earns nothing.

### 🧾 Receipt NFTs
Two kinds, both on X Layer. Neither can be sold or sent on, and neither holds amounts or personal data.

- **Escrow receipt** (`SotechyOrderReceipts`): minted to the buyer when they pay into the escrow. It follows the circuits' decisions (paid and held, shipped, on hold during a dispute, delivered, refunded), and its picture is drawn on chain from that status.
- **Sotechy receipt** (`SotechyReceipts`): every completed Sotechy order gets one, however it was paid. It records the store, the order number, the date and a fingerprint of the full receipt Sotechy keeps, so anyone holding the receipt can check it.

### 🔍 A public order checker on DeWEB
A page stored on chain, on our circuit's DeWEB container: enter an order number and see where its money is and what the circuits decided.

### 💸 Pay in USDT
At checkout, a buyer pays the order's total in USDT (USD₮0) on X Layer, from OKX Wallet or any wallet. They need no OKB for gas: they sign a permit, and Sotechy sends the payment and pays the fee. X Layer's fees are a fraction of a cent, and USDT moves from the OKX exchange to X Layer cheaply, which suits Nigerian buyers who already hold dollars there.

### 🏦 Paid in local fiat? Still on X Layer
Most Sotechy orders are paid in local fiat by bank transfer. The escrow holds only USDT, so a fiat payment stays with Sotechy and the store is paid on Sotechy's usual schedule. The order still earns its store tokens and gets its Sotechy receipt on X Layer, like every other order.

## Where TapeOut is used

The decisions run inside TapeOut circuits, minted on the existing **OrderGuard** processor on X Layer mainnet. Holding the money, the tokens, the receipts and the app run outside circuits.

| Circuit | What it decides | Kind | Gates |
|---|---|---|---|
| **Order Verdict** | From the order's facts (paid, store verified, shipped, delivered, confirm window over, ship-by deadline passed, dispute open, dispute won by the buyer, store cancelled): **release** to the store, **refund** the buyer, or neither | Combinational (`eval`) | 27 NAND |
| **New-Store Limit** | Is this order bigger than a new store is allowed? If so, release waits for a Sotechy review | Combinational (`eval`), an 8-bit comparator | 40 NAND |
| **Store Breaker** | Has this store just had a dispute? It trips and stays tripped, pausing that store's automatic releases until Sotechy clears it | Sequential (`step`), one LATCH | 5 NAND, 1 LATCH |

Every circuit is checked on every possible input, by our TAP-02 evaluator, by TapeOut's own reference evaluator, and by the real OrderGuard processor on a fork of mainnet. Pinouts and rules: [xlayer/circuits/README.md](xlayer/circuits/README.md).

The circuits are Sotechy's: each is an NFT on X Layer, so other marketplaces can use the same rules.

## How an order goes

```
Buyer picks "Pay with USDT on X Layer" in the Sotechy app
  (or any token: NEAR Intents swaps it into the order's exact USDT on X Layer)
  → the exact total goes into the escrow     → receipt NFT minted: "Paid, held"
  → the store ships; the buyer taps "I got it" (or the confirm window passes)
  → anyone calls settle(order): the escrow reads the order's facts, asks the circuits
      release → the store is paid,          receipt: "Delivered"
      refund  → the buyer is paid back,     receipt: "Refunded"
      neither → nothing moves yet (a dispute or review is open)
```

The delivered order earns the buyer its store tokens and gets its Sotechy receipt, both on X Layer. A refunded order earns nothing.

## Check it yourself

```bash
git submodule update --init                               # forge-std, for the contracts
cd xlayer/circuits && npm test && npm run check:reference # Node 22.18+, Python 3; nothing to install
cd ../contracts && forge test                             # Foundry
FORK=true forge test --match-path "test/fork/*"           # against the real OrderGuard, on a fork of X Layer mainnet
bash script/rehearse.sh                                   # the whole launch on a local copy of X Layer
```

The app side, end to end on a local copy of X Layer mainnet with the real escrow and circuits: `apps/api/dev/xlayer-e2e.mjs`.

What the contracts do, step by step: [xlayer/contracts/README.md](xlayer/contracts/README.md). Launching on mainnet: [xlayer/docs/LAUNCH.md](xlayer/docs/LAUNCH.md).

## Where it is in this repository

| Path | What's in it |
|---|---|
| [`xlayer/`](xlayer) | Everything that runs on X Layer, all new for Build X: the circuits and their tests, the escrow, the receipt NFT contract, the deploy scripts and the DeWEB order checker |
| [`apps/api/src/services/xlayer.ts`](apps/api/src/services/xlayer.ts) | The API's X Layer side: paying into the escrow, mirroring each order step and watching the escrow's events |
| [`apps/api/src/services/chain.ts`](apps/api/src/services/chain.ts) | Writing every order's store tokens and receipts to X Layer |
| [`apps/api/src/services/intents.ts`](apps/api/src/services/intents.ts) | Paying with any token through NEAR Intents, settled as USDT into the escrow |
| [`apps/web/public/pay/usdt.html`](apps/web/public/pay/usdt.html) | The pay page, sotechy.shop/pay/usdt |
| [`apps/mobile`](apps/mobile) | The Sotechy app: USDT at checkout and where the money is on each order |
| [`apps/merchant`](apps/merchant), [`apps/admin`](apps/admin) | The store dashboard (payouts follow the circuits) and Sotechy's admin (switches, contracts, operator gas) |
| [`apps/api/dev/xlayer-e2e.mjs`](apps/api/dev/xlayer-e2e.mjs) | The end-to-end run on a local copy of X Layer mainnet |
| [`docs/PRODUCT.md`](docs/PRODUCT.md) | The Sotechy marketplace itself: apps, stack and how it runs |

### The Build X changes to the app

All in this branch, live on [sotechy.shop](https://sotechy.shop). `apps/api/dev/xlayer-e2e.mjs` runs them end to end on a local copy of X Layer mainnet, with the real escrow and circuits: USDT paid, released and refunded; every order's store tokens and receipts written to X Layer; and a SOL payment through NEAR Intents, held in the escrow and refunded.

| Commit | What it adds |
|---|---|
| [`4921c67`](https://github.com/soke-dev/Sotechy-App/commit/4921c67) | API: pay with USDT on X Layer through the escrow, mirror each order step to it, and watch its events |
| [`1352599`](https://github.com/soke-dev/Sotechy-App/commit/1352599) | Admin → Settings: Pay with USDT on X Layer, with the escrow's setup and the operator's gas |
| [`17e4853`](https://github.com/soke-dev/Sotechy-App/commit/17e4853) | The pay page, sotechy.shop/pay/usdt: connect a wallet or open it in OKX Wallet, sign a USD₮0 permit, no OKB needed |
| [`a893d4b`](https://github.com/soke-dev/Sotechy-App/commit/a893d4b) | App: USDT on X Layer at checkout, and where the money is on each order, with a link to the order checker |
| [`34f9acc`](https://github.com/soke-dev/Sotechy-App/commit/34f9acc) | Store dashboard: a USDT order's payouts go out when the circuits release the money |
| [`e836543`](https://github.com/soke-dev/Sotechy-App/commit/e836543) | Store tokens and receipts deployed on X Layer |
| [`0afb6d1`](https://github.com/soke-dev/Sotechy-App/commit/0afb6d1) | API: every order's store tokens and receipts written to X Layer |
| [`f8a4743`](https://github.com/soke-dev/Sotechy-App/commit/f8a4743) | Admin → Tokens: X Layer's contracts, what's waiting to be written, and the operator's OKB |
| [`754fc6b`](https://github.com/soke-dev/Sotechy-App/commit/754fc6b) | API: pay with any token through NEAR Intents, settled as USDT into the escrow, with refunds sent back as the token paid |
| [`e4854a4`](https://github.com/soke-dev/Sotechy-App/commit/e4854a4) | App: paying with any token says the USDT is held in the escrow on X Layer |

## Status

| Part | Status |
|---|---|
| TapeOut circuit format (TAP-02) toolkit, passing the official test vectors | Done |
| The three circuits, tested on every input, and on the real OrderGuard processor | Done |
| The escrow, tested with a mock processor and against the real OrderGuard on a mainnet fork | Done |
| Receipt NFTs, and tokens minted on release | Done |
| DeWEB order checker page, and its publish script | Done |
| Launch scripts (tape out, deploy, publish), rehearsed on a copy of mainnet | Done |
| Mainnet: circuits taped out, contracts deployed, checker published on DeWEB | Done |
| In the app: the pay page, the order screens, the store and admin views | Done, live |
| Every order's store tokens and receipts written to X Layer | Done, live |
| Paying with any token through NEAR Intents, settled to the escrow | Done, live |

## Deployments (X Layer mainnet, chain 196)

| | Where |
|---|---|
| TapeOut processor (OrderGuard, processor #272) | [`0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355`](https://www.oklink.com/xlayer/address/0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355) |
| **Order Verdict** circuit | **#26** on OrderGuard |
| **New-Store Limit** circuit | **#27** on OrderGuard |
| **Store Breaker** circuit | **#28** on OrderGuard |
| `SotechyEscrow` | [`0xdfEE90861e00ed79963edB7e7c11facdBF930310`](https://www.oklink.com/xlayer/address/0xdfEE90861e00ed79963edB7e7c11facdBF930310) |
| `SotechyOrderReceipts` | [`0x80b42099567D5eF1A8e8421bD38ae6cAc589F180`](https://www.oklink.com/xlayer/address/0x80b42099567D5eF1A8e8421bD38ae6cAc589F180) |
| `SotechyTokens` (store tokens) | [`0x704c1Fc6e6adb2De17436b509e196F1A57968f7B`](https://www.oklink.com/xlayer/address/0x704c1Fc6e6adb2De17436b509e196F1A57968f7B) |
| `SotechyReceipts` (a receipt for every order) | [`0x04779caedcc9ecfd28a6a51cf85536be67db01db`](https://www.oklink.com/xlayer/address/0x04779caedcc9ecfd28a6a51cf85536be67db01db) |
| Order checker on DeWEB | `26.2.272.tape`, at [26-2-272.tapekit.org](https://26-2-272.tapekit.org/) (stored in circuit #26's container [`0xc3595E8d2405BD2df6ceC4Ef73452a41A892F52D`](https://www.oklink.com/xlayer/address/0xc3595E8d2405BD2df6ceC4Ef73452a41A892F52D)) |
| USD₮0 | [`0x779Ded0c9e1022225f8E0630b35a9b54bE713736`](https://www.oklink.com/xlayer/address/0x779Ded0c9e1022225f8E0630b35a9b54bE713736) |

The circuits' NFTs and the contracts are owned by Sotechy's wallet [`0xB73B75db9Da49F37f6f8aB658355DBE7D1558e89`](https://www.oklink.com/xlayer/address/0xB73B75db9Da49F37f6f8aB658355DBE7D1558e89).

## Repository layout

```
xlayer/spec/        TapeOut's TAP-02 circuit format, reference evaluator and test vectors (CC0)
xlayer/circuits/    the TAP-02 toolkit, the three circuits, netlists.json and their exhaustive tests
xlayer/contracts/   the escrow, the receipt NFT, the launch scripts, and Foundry tests (unit and mainnet fork)
xlayer/checker/     the order checker page, published on DeWEB
xlayer/docs/        the mainnet launch guide
apps/               the Sotechy app (Expo), store and admin dashboards (Next.js), website and API (Hono)
packages/           shared types and rules, and the store-token and receipt contracts
```

## Hackathon work and baseline

- **Everything in `xlayer/` is new**, written for Build X.
- **Baseline:** the rest of this repository, the Sotechy marketplace, existed before the event. Its store-token and receipt contracts are reused unchanged, deployed on X Layer during the event. Only the Build X changes to the app, listed above, are part of this entry.

## Built with

TapeOut (OrderGuard processor, TAP-02 netlists, DeWEB) · X Layer mainnet (chain 196) · USD₮0 · NEAR Intents · Solidity and Foundry · TypeScript and viem · Sotechy's app (Expo), dashboards (Next.js) and API (Hono)

## Team

Sotechy, Nigeria · [sotechy.shop](https://sotechy.shop) · hello@sotechy.shop · [@sotechyshop](https://x.com/sotechyshop)

## License

The X Layer code is MIT, see [xlayer/LICENSE](xlayer/LICENSE). The files in `xlayer/spec/` are TapeOut's, dedicated to the public domain (CC0).

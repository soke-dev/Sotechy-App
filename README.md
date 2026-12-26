# Sotechy on Stellar

**Receipts you can verify, rewards that stay where they belong, and a wallet that opens with your face. Live on Stellar mainnet in a marketplace people already shop at.**

[Sotechy](https://sotechy.shop) is a multi-store marketplace in Nigeria. Every store has its own reward token, Sotechy has **$SOTECHY**, and every order gets a receipt. For **Stellar Hacks: Full Orbit** we put the three things that need to be trusted on Stellar mainnet: receipts, store tokens and the shopper's wallet. Then we added paying with any Stellar asset.

**Get the app:** [App Store](https://apps.apple.com/ng/app/sotechy/id6829889326) · [Google Play](https://play.google.com/store/apps/details?id=shop.sotechy.app) · [the web](https://app.sotechy.shop)

| | |
| --- | --- |
| **Receipt NFTs** | A soulbound NFT for each order on the shopper's wallet. Its status moves paid → shipped → delivered, and anyone holding the full receipt can verify it |
| **Store tokens** | Each store's token is a Stellar asset that needs Sotechy's approval to hold and can be clawed back. Earned on delivery, spent at the store, and impossible to dump on a DEX |
| **Passkey wallets** | A Stellar smart wallet made with Face ID or a fingerprint. No seed phrase, no app to install, and Sotechy pays the fee |
| **Pay with Stellar** | USDC from any Stellar wallet, or XLM or any other asset converted to the exact USDC in the same payment |

## Who it's for

- **Shoppers in Nigeria** who want to buy from sellers someone has checked, keep a receipt they can prove, and earn rewards that are worth something.
- **Stores** that want buyers to trust them, a way to reward regulars without paying for it themselves, and payment in naira or digital dollars.

---

## How to run

**You need:** Node.js 20 or later with npm. To build and test the contracts you also need Rust (stable) and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli).

**Environment variables:** none. The demo makes new testnet accounts and funds them from Friendbot, so there are no keys to set and no secrets anywhere.

**The one command** (from the repository root), which runs everything on Stellar testnet:

```bash
cd demo && npm install && npm run demo
```

What it prints:

```
1. The receipt NFT contract
   ✓ Code hash b749511ed2a27b77d837379300622688be74c675b2b2d4a2f76c3c15c630f06d
   ✓ Deployed CDTB3BS2…  https://stellar.expert/explorer/testnet/contract/…
2. A store token: a Stellar asset that stays inside Sotechy
   ✓ The issuer requires approval to hold its tokens, and can revoke and claw back
3. The shopper's order is delivered: they earn $SOTECHY on their wallet, then spend some
   ✓ 12,000 $SOTECHY minted to the wallet
   ✓ They spend 2,500 at checkout: Sotechy claws them back
   ✓ a holder Sotechy hasn't approved can't receive it
4. The order's receipt: a soulbound NFT on the shopper's wallet, moving with the order
   ✓ Paid: receipt NFT #1 minted to the wallet
   ✓ Shipped
   ✓ Delivered, with the full receipt's fingerprint
   ✓ the full receipt checks out
   ✓ a changed receipt doesn't
   ✓ a delivered receipt can't move backwards
5. A shopper without a wallet: their receipt's fingerprint, as a transaction memo
6. Paying for an order: USDC, or XLM converted to the exact USDC in the same payment
   ✓ paid in XLM, the treasury got exactly 15.50 USDC in all

Everything checks out.
```

Every step prints its stellar.expert link. The script is [`demo/demo.mjs`](demo/demo.mjs), about 200 lines of `@stellar/stellar-sdk`.

## Live on mainnet

| What | On Stellar mainnet |
| --- | --- |
| Receipt NFT contract | [`CDARZ7T7…QYOW`](https://stellar.expert/explorer/public/contract/CDARZ7T7H7KLBEPLPGIOR4LZGUOYVI3YCR6ZBBGVTL6BDIA424LOQYOW) · upload [`77d29534…`](https://stellar.expert/explorer/public/tx/77d295344fb8c42b69aa50303a1acd4a54a594d2e1fbf3721d07a2e25f2a3127) · deploy [`da77b85e…`](https://stellar.expert/explorer/public/tx/da77b85e6ddc0b88486bd11d7e8134bc835eb434dfd2dd8c0e60bcc24a2528df) |
| $SOTECHY, the first store token | [asset](https://stellar.expert/explorer/public/asset/SOTECHY-GAIJAQAIT5MVDNX6NR7MSKLDXAWJO6RGSUVJACYB2UUUVBKY43OOD36Y) · asset contract [`CBOD5LHG…AXEM`](https://stellar.expert/explorer/public/contract/CBOD5LHGK73PECFSBB4EG4RGQHOTAUO5DIAW6YRNL4HJ6PR4YVHUAXEM) · [`b5eaea92…`](https://stellar.expert/explorer/public/tx/b5eaea921908515085708927eaf9bfe122f2db4d1146a3d5d6344ed323ab632a) |
| Issuer rules: approval required, revocable, clawback | [`87affdc7…`](https://stellar.expert/explorer/public/tx/87affdc717c546b829017553983b9f43759baaad1492a2e1ceddcdf89ab26f3e) |
| A shopper's passkey wallet | [`CCSYWBKZ…ISTV`](https://stellar.expert/explorer/public/contract/CCSYWBKZNCVKA6ET4JHD6CCVPOB72A6EH7EX5OUHBUUFV4UOCJBKISTV) · created [`3e58b227…`](https://stellar.expert/explorer/public/tx/3e58b227824e8c4150c4f6763066e31d359dcdb7eee159dac4aee70b9c16d250) |
| Its rewards: approved, then 665,500 $SOTECHY | [`da784c82…`](https://stellar.expert/explorer/public/tx/da784c82a6a6a84039758fb338464f4a9f65805d2a9bc27279e28550583b2236) · [`1d7a75da…`](https://stellar.expert/explorer/public/tx/1d7a75daefa833a4e08516ccbef9ac647998c691d25ae1e901e117b6b87cbd81) |
| Sotechy's operator: issues tokens, writes receipts, pays fees | [`GAIJAQAI…D36Y`](https://stellar.expert/explorer/public/account/GAIJAQAIT5MVDNX6NR7MSKLDXAWJO6RGSUVJACYB2UUUVBKY43OOD36Y) |
| Treasury, which receives USDC; its USDC trustline | [`GBXTNLER…BXJA`](https://stellar.expert/explorer/public/account/GBXTNLERBXP6AXEIWY2HQ4ZVQDE3XMQKQLWQHNVQO4BOFG3G5TAMBXJA) · [`452920c8…`](https://stellar.expert/explorer/public/tx/452920c8be12fd915ef72efcdc23d67908d3134d5ee18e73a5c03c308bcc5bc1) |

**Check the contract is this code.** Build it yourself and compare the hash with the one stellar.expert shows for the contract:

```bash
cargo test                # 12 tests across both contracts
stellar contract build    # target/wasm32v1-none/release/sotechy_receipts.wasm
sha256sum target/wasm32v1-none/release/sotechy_receipts.wasm
# b749511ed2a27b77d837379300622688be74c675b2b2d4a2f76c3c15c630f06d  (the mainnet contract's code)
```

---

## The core: receipts, tokens and wallets

### 1. Receipt NFTs: soulbound, status-tracking, verifiable

[`contracts/receipts`](contracts/receipts/src/lib.rs) is an 8 KB Soroban contract:

- **One NFT per order**, minted to the shopper's passkey wallet when the order is paid. A second mint for the same order is refused.
- **Status follows the order:** paid → shipped → delivered, or refunded. It only moves forward, and nothing follows delivered or refunded.
- **No personal data on chain.** It holds the order number, the store, the status and a **fingerprint**: keccak256 of the full receipt, with its keys in a fixed order and a random salt. The shopper keeps the full receipt in the app. `verify(token_id, fingerprint)` proves it matches and hasn't been changed.
- **Soulbound:** there's no transfer. It's a record of a purchase, not something to trade.
- **Wallet-friendly:** it follows the read side of SEP-50 (`name`, `symbol`, `token_uri`, `owner_of`, `balance`). Its metadata is served at `api.sotechy.shop/stellar/receipts/<id>`.
- **Cheap to run:** the contract never extends its own storage, so a mint pays only for what it writes. A first version that extended its TTL dragged the whole contract's code along on every mint, about 13 XLM each. This one pays only for the few entries it writes (0.007 XLM on testnet). Entries are archived after Stellar's minimum lifetime, and anyone can restore them.

A shopper without a passkey wallet still gets every receipt step on Stellar, as a Sotechy transaction whose `MEMO_HASH` is the fingerprint, for about 0.00001 XLM.

### 2. Store tokens that stay inside Sotechy

Each store's token is a **Stellar asset** issued by Sotechy's operator and used through its **Stellar Asset Contract**. There's no custom token contract, so wallets, explorers and the SDK already understand it. The issuer sets three flags:

- **Approval required (`AUTH_REQUIRED`):** only wallets Sotechy has approved can hold the token, so it can't be sold on a DEX or sent to an exchange.
- **Revocable (`AUTH_REVOCABLE`):** Sotechy can withdraw that approval.
- **Clawback (`AUTH_CLAWBACK_ENABLED`):** spending tokens at checkout claws them back, and so does a refund.

A shopper earns 1 token per ₦1 at the store when their order is delivered, plus 10% in $SOTECHY at other stores. Sotechy's own ledger stays the source of truth. A queue writes every change to Stellar, and a check every few minutes mints or claws back any difference, so a failed write repairs itself. That check put the 665,500 $SOTECHY in the table above on the wallet.

### 3. Passkey wallets

From the app, a shopper taps **Create my Stellar wallet** and confirms with Face ID or a fingerprint. That makes an **OpenZeppelin smart account** (through `smart-account-kit`), using the account contract and WebAuthn verifier already on mainnet:

- **The passkey is the only signer.** Sotechy holds no key to the wallet.
- **Sotechy relays and pays for creating it** (0.16 XLM on mainnet). Before submitting, the API checks the deployment really is the expected account code (its wasm hash).
- **It becomes the shopper's wallet in the app.** Activity, tokens and receipts link to stellar.expert, and Receive opens the wallet on Stellar.

The page is [`app/web/wallet.ts`](app/web/wallet.ts). Its passkey is bound to `sotechy.shop`, so it works the same on iPhone and Android.

---

## Paying with Stellar

At checkout the shopper picks **Pay with Stellar**, and [the pay page](app/web/pay.ts) offers two ways to pay:

- **Any Stellar wallet:** a QR code or a SEP-7 `web+stellar:pay` link with the amount, the treasury and the order number as the memo.
- **Connect a wallet** (Freighter, xBull, Albedo, Lobstr, Hana… through Stellar Wallets Kit) **and pay with anything:** the page quotes `strictReceivePaths` on Horizon and sends one `pathPaymentStrictReceive`, so the treasury always gets the exact USDC.

The order's naira total is converted at the live rate, rounded up to the cent, and the quote holds for 60 minutes. A watcher on Horizon matches the memo and confirms the order. A short payment keeps it waiting and shows staff the shortfall, and one paid in another asset is labelled "paid in XLM".

---

## How it fits together

```
Shopper's app (iOS, Android, web)
  │
  ├─► sotechy.shop/wallet/stellar ── passkey ──► OpenZeppelin smart account (Sotechy relays + pays)
  ├─► sotechy.shop/pay/stellar ───── SEP-7 / Wallets Kit ──► USDC or path payment ──► treasury
  │
  ▼
Sotechy API (Hono, Postgres) ── app/api/stellar.ts
  ├─ ledger + queue (chain_ops) ─► worker every 8 s
  │     ├─ receipt NFT: mint / set_status        (contracts/receipts)
  │     ├─ or a MEMO_HASH receipt transaction
  │     └─ store tokens: set_authorized / mint / clawback   (Stellar Asset Contracts)
  ├─ wallet check every 3 min: on-chain balances = ledger
  └─ Horizon watcher: treasury payments ─► order paid
```

| Folder | What's in it |
| --- | --- |
| [`contracts/receipts`](contracts/receipts) | The receipt NFT contract (on mainnet) and its tests |
| [`contracts/sotechy`](contracts/sotechy) | The first design: tokens and receipts in one contract (7 tests, testnet). See [design choices](#design-choices) |
| [`demo`](demo) | The end-to-end testnet run |
| [`app/api`](app/api) | Sotechy's Stellar module from the production API: the queue writer, payments watcher, wallet relay, wallet check, receipt metadata, routes, schema and migration |
| [`app/web`](app/web) | The pay page and the passkey wallet page (`npm install && npm run build`) |
| [`app/mobile`](app/mobile), [`app/admin`](app/admin) | The app's wallet hook, and the admin card: on/off for staff or everyone, operator XLM, receipts written, a button to put old receipts on Stellar |
| [`scripts`](scripts) | Mainnet setup (the treasury's USDC trustline) and the receipt contract deploy |

`app/` is taken from Sotechy's production code and runs inside Sotechy's API and apps. The contracts and the demo run on their own. The full source of the apps it comes from (API, mobile app, admin and website) is on this repository's [`main` branch](https://github.com/soke-dev/Sotechy-App/tree/main); the Stellar module there is `apps/api/src/services/stellar.ts`.

## Design choices

- **Stellar Asset Contracts for tokens, not a custom contract.** The first design ([`contracts/sotechy`](contracts/sotechy)) kept balances inside one Soroban contract. Moving tokens to real Stellar assets made them visible in every wallet and explorer, and let the issuer flags enforce "only inside Sotechy" at the protocol level. It also cut the mainnet upload from 18 KB to 8 KB: the receipt contract cost 11.66 XLM to upload instead of about 25.
- **NFTs only where there's a wallet.** A receipt NFT needs an owner, so it goes to shoppers with a passkey wallet. Everyone else's receipts still go on Stellar as memo-hash transactions, at a fraction of a cent.
- **The operator key isn't the treasury key.** The API holds only the operator key, which issues tokens, writes receipts and pays fees. The treasury that receives USDC is a separate account whose key never touches the server.
- **Pay-page links can't be redirected.** Pay and wallet links carry an HMAC token from the API. The pages only talk to `api.sotechy.shop`, so a crafted link can't make sotechy.shop show someone else's address.

What each action cost on mainnet:

| Action | Cost |
| --- | --- |
| Upload / deploy the receipt contract | 11.66 / 0.044 XLM |
| Create a passkey wallet | 0.16 XLM |
| Create a store token's asset contract (once per store) | 0.082 XLM |
| Approve a wallet for a token (once per wallet and token) | 0.038 XLM |
| Mint or claw back tokens | 0.0004 XLM |
| A memo-hash receipt | 0.00001 XLM |

## Built during Stellar Hacks: Full Orbit

Everything in this repository was built for the hackathon, and every commit on this branch is from the event:
- both contracts
- the testnet demo
- the Stellar module in Sotechy's API
- the two web pages
- the app and admin pieces
- the mainnet deployment

Sotechy's marketplace (stores, orders, the token ledger, the apps) existed before. Its full source is on the [`main` branch](https://github.com/soke-dev/Sotechy-App/tree/main).

## Status: what's live, and what isn't yet

Honest notes, as of submission:

- **Live on mainnet:**
  - the receipt NFT contract
  - $SOTECHY as a Stellar asset, with its issuer rules
  - a real passkey wallet holding 665,500 $SOTECHY
  - the treasury's USDC trustline
  - **Pay with Stellar** switched on for everyone in the Sotechy app
- **Not yet seen on mainnet:** no shopper has paid with Stellar or been minted a receipt NFT on mainnet yet; those wait for real orders. Both flows run end to end on testnet in the demo above.
- **The demo's wallet is a stand-in.** Making a real passkey wallet needs a phone's Face ID or fingerprint, so the demo uses a second deployed contract as the wallet. Any contract address can hold Stellar assets and NFTs in the same way.
- **The demo's USDC is a test issuer.** Testnet has no Circle USDC to hand out, so the demo issues its own "USDC" and offers it for XLM, which is how the path payment finds a route.
- **`app/` doesn't build on its own.** It's an excerpt that relies on Sotechy's database, sign-in and token ledger; it builds and runs inside the full app on `main`.
- **Receipt storage isn't extended.** After Stellar's minimum lifetime (about 120 days) a receipt is archived, and anyone can restore it.

**Next:**
- receipt NFTs for orders made before a shopper's wallet existed
- paying straight from the passkey wallet
- a backup signer for passkey wallets, so a shopper can always reach their wallet without sotechy.shop

## License

MIT

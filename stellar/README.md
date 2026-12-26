# Sotechy on Stellar

What runs on Stellar mainnet is built from Stellar's own parts, so there's no contract of Sotechy's to deploy:

- **Payments:** shoppers pay an order in USDC to Sotechy's treasury, from any Stellar wallet (a SEP-7 link or QR), or connect a wallet and pay with XLM or any asset they hold: Stellar's exchange converts it to the exact USDC in the same payment (a path payment). The order number is the memo; the API's watcher matches it and marks the order paid. See `apps/api/src/services/stellar.ts` and the pay page `apps/web/stellar/pay.ts`.
- **Receipts:** every step of an order's receipt (paid, on its way, delivered, refunded) is a Sotechy transaction whose memo is the receipt's fingerprint (keccak256 of the full receipt), so anyone holding the receipt can check it on chain.
- **Store tokens:** each store's token is a Stellar asset issued by Sotechy's operator, through its built-in asset contract. It needs Sotechy's authorisation to hold and Sotechy can claw it back, so it stays inside Sotechy: earned on delivery, spent at its store.
- **Passkey wallets:** shoppers make their own Stellar wallet with Face ID, a fingerprint or their phone lock (an OpenZeppelin smart account, through smart-account-kit). Sotechy pays to create it, and their store tokens live on it. See `apps/web/stellar/wallet.ts`.

`dev/stellar-e2e.mjs` in `apps/api` runs it end to end on testnet.

## `contracts/receipts`: receipt NFTs (on mainnet)

Shoppers with a passkey wallet get each order's receipt as a soulbound NFT, minted when the order is paid and moved on with it (on its way, delivered, or refunded). It holds the order number, the store, the status and the receipt's fingerprint, and follows the read side of SEP-50 (`name`, `symbol`, `token_uri`, `owner_of`, `balance`); metadata is served at `https://api.sotechy.shop/stellar/receipts/<id>`. Shoppers without a wallet get the fingerprint transaction instead.

- Mainnet: [`CDARZ7T7H7KLBEPLPGIOR4LZGUOYVI3YCR6ZBBGVTL6BDIA424LOQYOW`](https://stellar.expert/explorer/public/contract/CDARZ7T7H7KLBEPLPGIOR4LZGUOYVI3YCR6ZBBGVTL6BDIA424LOQYOW), admin the operator. Upload [77d29534…](https://stellar.expert/explorer/public/tx/77d295344fb8c42b69aa50303a1acd4a54a594d2e1fbf3721d07a2e25f2a3127) (11.66 XLM), deploy [da77b85e…](https://stellar.expert/explorer/public/tx/da77b85e6ddc0b88486bd11d7e8134bc835eb434dfd2dd8c0e60bcc24a2528df).
- Storage isn't extended by the contract, so each mint pays only for what it writes; after Stellar's minimum (about 120 days) entries are archived and can be restored.
- `cargo test -p sotechy-receipts` (5 tests); `scripts/deploy-receipts.sh` deploys it.

## `contracts/sotechy` (not deployed)

A Soroban contract with the same rules as Sotechy's NEAR contract: store tokens and soulbound receipts whose status moves with the order. It's tested (`cargo test`, 7 tests) and works on testnet, but uploading it to mainnet costs about 25 XLM, so mainnet uses the built-in parts above instead.

```bash
cargo test
stellar contract build
```

## Mainnet setup

`scripts/mainnet-setup.sh`, once the operator and treasury accounts are funded.

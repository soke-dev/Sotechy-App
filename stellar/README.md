# Sotechy on Stellar

What runs on Stellar mainnet is built from Stellar's own parts, so there's no contract of Sotechy's to deploy:

- **Payments:** shoppers pay an order in USDC to Sotechy's treasury, from any Stellar wallet (a SEP-7 link or QR), or connect a wallet and pay with XLM or any asset they hold: Stellar's exchange converts it to the exact USDC in the same payment (a path payment). The order number is the memo; the API's watcher matches it and marks the order paid. See `apps/api/src/services/stellar.ts` and the pay page `apps/web/stellar/pay.ts`.
- **Receipts:** every step of an order's receipt (paid, on its way, delivered, refunded) is a Sotechy transaction whose memo is the receipt's fingerprint (keccak256 of the full receipt), so anyone holding the receipt can check it on chain.
- **Store tokens:** each store's token is a Stellar asset issued by Sotechy's operator, through its built-in asset contract. It needs Sotechy's authorisation to hold and Sotechy can claw it back, so it stays inside Sotechy: earned on delivery, spent at its store.
- **Passkey wallets:** shoppers make their own Stellar wallet with Face ID, a fingerprint or their phone lock (an OpenZeppelin smart account, through smart-account-kit). Sotechy pays to create it, and their store tokens live on it. See `apps/web/stellar/wallet.ts`.

`dev/stellar-e2e.mjs` in `apps/api` runs it end to end on testnet.

## `contracts/sotechy` (not deployed)

A Soroban contract with the same rules as Sotechy's NEAR contract: store tokens and soulbound receipts whose status moves with the order. It's tested (`cargo test`, 7 tests) and works on testnet, but uploading it to mainnet costs about 25 XLM, so mainnet uses the built-in parts above instead.

```bash
cargo test
stellar contract build
```

## Mainnet setup

`scripts/mainnet-setup.sh`, once the operator and treasury accounts are funded.

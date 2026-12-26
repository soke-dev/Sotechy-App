#!/usr/bin/env bash
# Puts the receipt NFT contract (contracts/receipts) on Stellar mainnet, run from WSL with the Stellar CLI.
# The operator uploads it (about 13.6 XLM for the 8 KB contract) and is its admin, so the API can mint with the
# key it already has. Then set STELLAR_RECEIPTS_CONTRACT on Railway (api) to the C… address it prints.
set -euo pipefail
export PATH=$HOME/.local/bin:$HOME/.cargo/bin:$PATH
cd "$(dirname "$0")/.."
NET=(--rpc-url https://mainnet.sorobanrpc.com --network-passphrase "Public Global Stellar Network ; September 2015")
stellar contract build --package sotechy-receipts
OP=$(stellar keys address sotechy-operator)
echo "Operator (admin): $OP"
stellar contract deploy --wasm target/wasm32v1-none/release/sotechy_receipts.wasm --source sotechy-operator "${NET[@]}" \
  -- --admin "$OP" --base_uri "https://api.sotechy.shop/stellar/receipts/"

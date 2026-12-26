#!/usr/bin/env bash
# One-time Stellar mainnet setup for Sotechy, run from WSL with the Stellar CLI once the two accounts are funded:
#   operator  (sotechy-operator): issues store tokens, records receipts, pays for passkey wallets; ~8 XLM
#   treasury  (sotechy-treasury): receives shoppers' USDC; ~2 XLM; its key stays on this machine
# The operator's issuer rules (authorisation required, clawback) are set by the API itself the first time it needs them.
set -euo pipefail
export PATH=$HOME/.local/bin:$PATH
PASS="Public Global Stellar Network ; September 2015"
stellar network ls 2>/dev/null | grep -q '^mainnet$' || stellar network add mainnet --rpc-url https://mainnet.sorobanrpc.com --network-passphrase "$PASS"
USDC=USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN
echo "Operator: $(stellar keys address sotechy-operator)"
echo "Treasury: $(stellar keys address sotechy-treasury)"
# The treasury opts in to holding Circle's USDC (a trustline; locks 0.5 XLM)
stellar tx new change-trust --source sotechy-treasury --line "$USDC" --network mainnet
echo "Done. Set on Railway (api): STELLAR_NETWORK=mainnet, STELLAR_TREASURY=<treasury>, STELLAR_OPERATOR_SECRET=<operator secret, via stdin>"

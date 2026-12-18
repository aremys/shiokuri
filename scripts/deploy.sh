#!/usr/bin/env bash
# Shiokuri — one-command testnet setup.
# Creates funded test accounts, a test USDC asset, deploys the vault, sets the
# rules, funds it, and writes app/.env.local + agent/.env.
#
# Needs: stellar CLI 30.x, Rust + `rustup target add wasm32v1-none`.
# Safe to re-run: existing keys are reused; a NEW vault is deployed each run.
#
# Use a passkey smart account for Mum instead of a regular key:
#   MUM_ADDRESS=C... ./scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

NET="--network testnet"
P=shk   # key-name prefix, keeps these keys apart from your own
USD=10000000  # 1 USDC in 7-decimal units

say() { printf "\n\033[1;31m仕\033[0m \033[1m%s\033[0m\n" "$*"; }
addr() { stellar keys address "$P-$1"; }
secret() { stellar keys secret "$P-$1" 2>/dev/null || stellar keys show "$P-$1"; }

PEOPLE=(issuer sender mum tunde ngozi chidi agent school school_new market pharmacy transport dataplug powerhub hospital)
say "1/7  Test accounts (funded by Friendbot)"
for who in "${PEOPLE[@]}"; do
  stellar keys address "$P-$who" >/dev/null 2>&1 || stellar keys generate "$P-$who" $NET --fund >/dev/null
  printf "  %-10s %s\n" "$who" "$(addr "$who")"
done

say "2/7  Test USDC (issued by $P-issuer)"
ASSET="USDC:$(addr issuer)"
TOKEN=$(stellar contract asset deploy --asset "$ASSET" --source "$P-issuer" $NET 2>/dev/null \
  || stellar contract id asset --asset "$ASSET" $NET)
echo "  token: $TOKEN"

say "3/7  Trustlines for everyone who receives USDC"
for who in sender school school_new market pharmacy transport dataplug powerhub hospital; do
  stellar tx new change-trust --source "$P-$who" --line "$ASSET" $NET >/dev/null 2>&1 || true
done
stellar contract invoke --id "$TOKEN" --source "$P-issuer" $NET -- \
  mint --to "$(addr sender)" --amount $((2000 * USD)) >/dev/null
echo "  minted 2,000 USDC to sender"

say "4/7  Build + deploy the vault"
stellar contract build >/dev/null
WASM=target/wasm32v1-none/release/shiokuri_vault.wasm
MUM=${MUM_ADDRESS:-$(addr mum)}
VAULT=$(stellar contract deploy --wasm "$WASM" --source "$P-sender" $NET -- \
  --sender "$(addr sender)" \
  --beneficiary "$MUM" \
  --token "$TOKEN" \
  --daily_limit $((10 * USD)) \
  --guardians "[\"$(addr tunde)\",\"$(addr ngozi)\",\"$(addr chidi)\"]" \
  --threshold 2)
echo "  vault: $VAULT"

inv() { stellar contract invoke --id "$VAULT" --source "$P-sender" $NET -- "$@" >/dev/null; }

say "5/7  Rules: school pot + agent leash"
inv add_pot --name school --recipient "$(addr school)" --due $(( $(date +%s) + 90 * 86400 ))
inv set_agent --agent "$(addr agent)" --daily_limit $((5 * USD)) \
  --merchants "[\"$(addr dataplug)\",\"$(addr powerhub)\"]"

say "6/7  Send money home (100 allowance · 300 school · 200 emergency)"
inv fund --from "$(addr sender)" --target '"Allowance"' --amount $((100 * USD))
inv fund --from "$(addr sender)" --target '{"Pot":"school"}' --amount $((300 * USD))
inv fund --from "$(addr sender)" --target '"Emergency"' --amount $((200 * USD))

say "7/7  Writing app/.env.local and agent/.env"
BOOK=$(printf '{"mum":"%s","ngozi":"%s","tunde":"%s","chidi":"%s","agent":"%s","school":"%s","market":"%s","pharmacy":"%s","transport":"%s","dataplug":"%s","powerhub":"%s","hospital":"%s","school_new":"%s"}' \
  "$MUM" "$(addr ngozi)" "$(addr tunde)" "$(addr chidi)" "$(addr agent)" "$(addr school)" "$(addr market)" \
  "$(addr pharmacy)" "$(addr transport)" "$(addr dataplug)" "$(addr powerhub)" "$(addr hospital)" "$(addr school_new)")
# The installed vault Wasm: "Start a vault" in the app makes new vaults from it.
WASM_HASH=$(sha256sum "$WASM" | cut -d' ' -f1)
cat > app/.env.local <<ENV
VITE_VAULT_ID=$VAULT
VITE_ADDRESS_BOOK=$BOOK
VITE_VAULT_WASM_HASH=$WASM_HASH
ENV
cat > agent/.env <<ENV
VAULT_ID=$VAULT
TOKEN_ID=$TOKEN
AGENT_SECRET=$(secret agent)
DATAPLUG_ADDRESS=$(addr dataplug)
POWERHUB_ADDRESS=$(addr powerhub)
ROGUE_ADDRESS=$(addr market)
ENV

say "Done"
cat <<MSG
  Vault:    https://stellar.expert/explorer/testnet/contract/$VAULT
  App:      cd app && npm install && npm run dev
  Agent:    cd agent && npm install && npm run demo
  Signing:  import the test keys you need into Varial (stellar keys secret $P-mum, $P-tunde, ...)
MSG

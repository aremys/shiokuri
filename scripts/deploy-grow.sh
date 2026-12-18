#!/usr/bin/env bash
# Shiokuri — testnet vault that can grow pots in Blend's testnet v2.1 pool.
#
# Uses the shk-* accounts from deploy.sh (run that first). Blend's testnet pool
# lends Blend's own test USDC, so the vault uses that token. The sender gets
# test USDC by borrowing it from the same pool against free testnet XLM.
#
# Writes app/.env.local and agent/.env for this vault (the earlier vault stays
# on-chain; its proof is in the README).
set -euo pipefail
cd "$(dirname "$0")/.."

NET="--network testnet"
P=shk
USD=10000000
POOL=${BLEND_POOL:-CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q}   # Blend testnet v2.1 pool
TOKEN=${BLEND_USDC:-CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU}   # Blend testnet USDC
XLM=CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC                    # native XLM (SAC)

say() { printf "\n\033[1;32m育\033[0m \033[1m%s\033[0m\n" "$*"; }
addr() { stellar keys address "$P-$1"; }
secret() { stellar keys secret "$P-$1" 2>/dev/null || stellar keys show "$P-$1"; }

stellar keys address "$P-sender" >/dev/null 2>&1 || { echo "Run ./scripts/deploy.sh first (it creates the shk-* accounts)."; exit 1; }

say "1/6  Blend testnet USDC"
ASSET=$(stellar contract invoke --id "$TOKEN" --source "$P-sender" $NET -- name | tr -d '"')
echo "  asset: $ASSET   pool: $POOL"

say "2/6  Trustlines to Blend's test USDC"
for who in sender school school_new market pharmacy transport dataplug powerhub hospital; do
  stellar tx new change-trust --source "$P-$who" --line "$ASSET" $NET >/dev/null 2>&1 || true
done

say "3/6  Sender gets 400 test USDC from Blend (8,000 testnet XLM as collateral)"
usdc_bal() { stellar contract invoke --id "$TOKEN" --source "$P-sender" $NET -- balance --id "$(addr sender)" | tr -d '"'; }
if [ "$(usdc_bal)" -ge $((390 * USD)) ]; then
  echo "  already has test USDC, skipping the borrow"
else
  BORROW="{\"request_type\":4,\"address\":\"$TOKEN\",\"amount\":\"$((400 * USD))\"}"
  COLLAT="{\"request_type\":2,\"address\":\"$XLM\",\"amount\":\"$((8000 * USD))\"}"
  sub() { stellar contract invoke --id "$POOL" --source "$P-sender" $NET -- submit \
    --from "$(addr sender)" --spender "$(addr sender)" --to "$(addr sender)" --requests "$1" >/dev/null; }
  # First run: post XLM collateral and borrow. Later runs: borrow against the collateral already there.
  sub "[$COLLAT,$BORROW]" 2>/dev/null || sub "[$BORROW]"
fi
echo "  sender USDC: $(usdc_bal)"

say "4/6  Build + deploy the vault (growing enabled)"
stellar contract build >/dev/null
WASM=target/wasm32v1-none/release/shiokuri_vault.wasm
MUM=${MUM_ADDRESS:-$(addr mum)}
VAULT=$(stellar contract deploy --wasm "$WASM" --source "$P-sender" $NET -- \
  --sender "$(addr sender)" --beneficiary "$MUM" --token "$TOKEN" \
  --daily_limit $((10 * USD)) \
  --guardians "[\"$(addr tunde)\",\"$(addr ngozi)\",\"$(addr chidi)\"]" --threshold 2 \
  --yield_pool "\"$POOL\"")   # Option<Address>: the CLI wants a JSON string
echo "  vault: $VAULT"
inv() { stellar contract invoke --id "$VAULT" --source "$P-sender" $NET -- "$@" >/dev/null; }

say "5/6  Rules + money home (school fees due in 90 days)"
inv add_pot --name school --recipient "$(addr school)" --due $(( $(date +%s) + 90 * 86400 ))
inv set_agent --agent "$(addr agent)" --daily_limit $((5 * USD)) --merchants "[\"$(addr dataplug)\",\"$(addr powerhub)\"]"
inv fund --from "$(addr sender)" --target '"Allowance"' --amount $((50 * USD))
inv fund --from "$(addr sender)" --target '{"Pot":"school"}' --amount $((300 * USD))
inv fund --from "$(addr sender)" --target '"Emergency"' --amount $((40 * USD))

say "6/6  Writing app/.env.local and agent/.env"
BOOK=$(printf '{"mum":"%s","ngozi":"%s","tunde":"%s","chidi":"%s","agent":"%s","school":"%s","market":"%s","pharmacy":"%s","transport":"%s","dataplug":"%s","powerhub":"%s","hospital":"%s","school_new":"%s"}' \
  "$MUM" "$(addr ngozi)" "$(addr tunde)" "$(addr chidi)" "$(addr agent)" "$(addr school)" "$(addr market)" \
  "$(addr pharmacy)" "$(addr transport)" "$(addr dataplug)" "$(addr powerhub)" "$(addr hospital)" "$(addr school_new)")
printf 'VITE_VAULT_ID=%s\nVITE_ADDRESS_BOOK=%s\n' "$VAULT" "$BOOK" > app/.env.local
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
  Vault:  https://stellar.expert/explorer/testnet/contract/$VAULT

  Try it (Mum chooses to grow, then stops):
    V=$VAULT
    stellar contract invoke --id \$V --source $P-mum --network testnet -- grow_pot --name school
    stellar contract invoke --id \$V --source $P-mum --network testnet -- state      # see "growth"
    stellar contract invoke --id \$V --source $P-mum --network testnet -- stop_growing --name school
MSG

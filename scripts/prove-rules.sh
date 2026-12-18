#!/usr/bin/env bash
# Shiokuri: prove the safety rules on Stellar testnet.
# Run after ./scripts/deploy.sh (uses the vault in app/.env.local).
#
#  1. A spend that says what it's for, kept in the on-chain record
#  2. Changing the school's account: two people, then a 48-hour wait
#     - the proposer can't approve their own change
#     - it can't take effect early
#     - anyone in the family can cancel
#  3. A swapped emergency request can't borrow an earlier approval
#
# Refusals are expected: each one prints the contract's own error.
set -uo pipefail
cd "$(dirname "$0")/.."

NET="--network testnet"
P=shk
USD=10000000
VAULT=$(grep '^VITE_VAULT_ID=' app/.env.local | cut -d= -f2)
[ -n "$VAULT" ] || { echo "No vault in app/.env.local. Run ./scripts/deploy.sh first."; exit 1; }
addr() { stellar keys address "$P-$1"; }
say() { printf "\n\033[1;31m仕\033[0m \033[1m%s\033[0m\n" "$*"; }

# ok <who> <fn> args...   expects success, prints the transaction link
ok() {
  local who=$1; shift
  local out status
  out=$(stellar contract invoke --id "$VAULT" --source "$P-$who" $NET -- "$@" 2>&1); status=$?
  local hash; hash=$(grep -oE '[0-9a-f]{64}' <<<"$out" | head -1)
  if [ $status -eq 0 ]; then
    printf "  \033[32m✓\033[0m %-38s https://stellar.expert/explorer/testnet/tx/%s\n" "$1" "$hash"
  else
    printf "  \033[31m✗ unexpected failure:\033[0m %s\n%s\n" "$1" "$out"; exit 1
  fi
}
# refused <who> <expected error #> <why> <fn> args...   expects the contract to refuse
refused() {
  local who=$1 code=$2 why=$3; shift 3
  local out; out=$(stellar contract invoke --id "$VAULT" --source "$P-$who" $NET --send=no -- "$@" 2>&1)
  if grep -q "Error(Contract, #$code)" <<<"$out"; then
    printf "  \033[33m⨯\033[0m %-38s refused: Error(Contract, #%s) %s\n" "$1" "$code" "$why"
  else
    printf "  \033[31m✗ expected Error(Contract, #%s) for %s, got:\033[0m\n%s\n" "$code" "$1" "$out"; exit 1
  fi
}

MUM=$(grep -o '"mum":"[^"]*"' app/.env.local | cut -d'"' -f4)
echo "vault: https://stellar.expert/explorer/testnet/contract/$VAULT"

say "1. A spend that says what it's for"
if [[ "$MUM" == G* ]]; then
  ok mum spend --to "$(addr market)" --amount $((3 * USD)) --note '"rice and pepper"'
  refused mum 25 "(NoteTooLong)" spend --to "$(addr market)" --amount $USD \
    --note '"a note that goes on and on about what the money was for, far past the limit"'
else
  echo "  Mum is a passkey account here; make this spend in the app with her fingerprint."
fi

say "2. Changing the school's account"
ok sender propose_recipient --by "$(addr sender)" --name school --new_recipient "$(addr school_new)"
refused sender 10 "(the proposer can't approve)" approve_recipient --by "$(addr sender)" --name school --new_recipient "$(addr school_new)"
refused sender 22 "(needs a second person first)" apply_recipient --name school
ok tunde approve_recipient --by "$(addr tunde)" --name school --new_recipient "$(addr school_new)"
refused sender 22 "(48-hour wait has started)" apply_recipient --name school
ok chidi cancel_recipient --by "$(addr chidi)" --name school
echo "  The school's account is unchanged. Proposing again and leaving it to count down:"
ok sender propose_recipient --by "$(addr sender)" --name school --new_recipient "$(addr school_new)"
ok tunde approve_recipient --by "$(addr tunde)" --name school --new_recipient "$(addr school_new)"
echo "  Open the app: Home shows the change, and anyone can cancel it for the next 48 hours."

say "3. A swapped emergency request"
if [[ "$MUM" == G* ]]; then
  ok mum request_emergency --to "$(addr hospital)" --amount $((50 * USD))
  ok tunde approve_emergency --guardian "$(addr tunde)" --to "$(addr hospital)" --amount $((50 * USD))
  ok mum request_emergency --to "$(addr market)" --amount $((190 * USD))
  refused ngozi 24 "(RequestChanged)" approve_emergency --guardian "$(addr ngozi)" --to "$(addr hospital)" --amount $((50 * USD))
else
  echo "  Mum is a passkey account here; try this one in the app."
fi

say "The record the sender can read"
stellar contract invoke --id "$VAULT" --source "$P-sender" $NET --send=no -- state 2>/dev/null \
  | python3 -c "$(cat <<'PY'
import json, sys
s = json.load(sys.stdin)
for p in s["payments"]:
    print(f"  {p['kind']:<8} {int(p['amount']) / 1e7:>8.2f} USDC  {p['note']}")
PY
)" \
  || echo "  (open the app as Auntie Ngozi to see it)"

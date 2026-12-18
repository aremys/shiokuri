# AGENTS.md — how to run Shiokuri

## Fastest check (no wallet, no network)
    cd app && npm install && npm run dev        # demo mode, http://localhost:5173
    cargo test                                   # 17 contract tests (5 against a real Blend pool)

## Full testnet run
    rustup target add wasm32v1-none
    ./scripts/deploy.sh                          # writes app/.env.local and agent/.env
    cd app && npm install && npm run dev
    cd agent && npm install && npm run demo
    ./scripts/deploy-grow.sh                     # optional: vault with opt-in Blend yield

## Environment variables (no secrets in the repo)
- app/.env.local: VITE_VAULT_ID, VITE_ADDRESS_BOOK (written by deploy.sh); optional VITE_NGN_RATE,
  VITE_ACCOUNT_WASM_HASH, VITE_WEBAUTHN_VERIFIER, VITE_RELAYER_URL for passkeys (default to SDF testnet)
- agent/.env: VAULT_ID, TOKEN_ID, AGENT_SECRET (testnet key), DATAPLUG_ADDRESS, POWERHUB_ADDRESS, ROGUE_ADDRESS

## Layout
contracts/shiokuri_vault (Soroban, Rust) · app (React/Vite) · agent (Node, x402 merchants) · scripts/deploy.sh

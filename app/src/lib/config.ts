// All live-mode settings come from .env (see .env.example).
// With no VAULT_ID set, the app runs in demo mode: same rules, simulated locally.
const env = import.meta.env;

export const config = {
  vaultId: (env.VITE_VAULT_ID as string | undefined) || "",
  rpcUrl: (env.VITE_RPC_URL as string | undefined) || "https://soroban-testnet.stellar.org",
  networkPassphrase:
    (env.VITE_NETWORK_PASSPHRASE as string | undefined) || "Test SDF Network ; September 2015",
  explorer: (env.VITE_EXPLORER as string | undefined) || "https://stellar.expert/explorer/testnet",
  // Naira per USDC. Display only; label it in the UI as an indicative rate.
  ngnRate: Number(env.VITE_NGN_RATE || 1500),
  // Smart Account Kit (passkeys). IDs from the kit's deployments doc.
  accountWasmHash: (env.VITE_ACCOUNT_WASM_HASH as string | undefined) || "",
  webauthnVerifier: (env.VITE_WEBAUTHN_VERIFIER as string | undefined) || "",
  relayerUrl: (env.VITE_RELAYER_URL as string | undefined) || undefined,
};

export const isLive = Boolean(config.vaultId);
export const passkeysEnabled = Boolean(config.accountWasmHash && config.webauthnVerifier);

/** USDC on Stellar uses 7 decimals. */
export const DECIMALS = 10_000_000n;

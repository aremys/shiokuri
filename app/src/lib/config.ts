// All live-mode settings come from .env (see .env.example).
// With no VAULT_ID set, the app runs in demo mode: same rules, simulated locally.
const env = import.meta.env;

/** Which vault to open: a ?vault= link, then the last one opened here, then .env. */
function pickVault(): string {
  try {
    const fromUrl = new URLSearchParams(location.search).get("vault");
    if (fromUrl && /^C[A-Z2-7]{55}$/.test(fromUrl)) {
      localStorage.setItem("shk-vault", fromUrl);
      return fromUrl;
    }
    const saved = localStorage.getItem("shk-vault");
    if (saved === "demo") return "";
    if (saved) return saved;
  } catch {
    /* private mode */
  }
  return (env.VITE_VAULT_ID as string | undefined) || "";
}

export const config = {
  vaultId: pickVault(),
  horizonUrl: (env.VITE_HORIZON_URL as string | undefined) || "https://horizon-testnet.stellar.org",
  // The vault contract's Wasm, already installed on testnet (scripts/deploy.sh). New vaults are made from it.
  vaultWasmHash: (env.VITE_VAULT_WASM_HASH as string | undefined) || "609f3abfdad872d467efac42fabac12b044f92e9cd026998d4d3813669eed943",
  // Circle's testnet USDC (free from faucet.circle.com). New vaults hold this.
  usdcIssuer: (env.VITE_USDC_ISSUER as string | undefined) || "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  rpcUrl: (env.VITE_RPC_URL as string | undefined) || "https://soroban-testnet.stellar.org",
  networkPassphrase:
    (env.VITE_NETWORK_PASSPHRASE as string | undefined) || "Test SDF Network ; September 2015",
  explorer: (env.VITE_EXPLORER as string | undefined) || "https://stellar.expert/explorer/testnet",
  // Naira per USDC. Display only; label it in the UI as an indicative rate.
  ngnRate: Number(env.VITE_NGN_RATE || 1500),
  // Smart Account Kit (passkeys). Defaults: SDF's testnet deployments
  // (stellar-accounts v0.8.0 account, WebAuthn verifier) and SDF's testnet
  // relayer, which pays fees so Mum never needs XLM.
  accountWasmHash: (env.VITE_ACCOUNT_WASM_HASH as string | undefined) || "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  webauthnVerifier: (env.VITE_WEBAUTHN_VERIFIER as string | undefined) || "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  relayerUrl: (env.VITE_RELAYER_URL as string | undefined) ?? "https://smart-account-relayer-proxy.sdf-ecosystem.workers.dev",
};

export const isLive = Boolean(config.vaultId);

/** Open a vault by id ("" = the demo) and reload. */
export function openVault(id: string, book?: string) {
  try {
    localStorage.setItem("shk-vault", id || "demo");
  } catch {
    /* private mode */
  }
  const url = new URL(location.href);
  url.search = id ? `?vault=${id}${book ? `&book=${book}` : ""}` : "";
  location.href = url.toString();
}
export const passkeysEnabled = Boolean(config.accountWasmHash && config.webauthnVerifier);

/** USDC on Stellar uses 7 decimals. */
export const DECIMALS = 10_000_000n;

/** Seconds in one "hour" of the 48-hour account-change wait. The demo runs it
 * at 1 second per hour so you can watch it finish. */
export const CHANGE_HOUR = isLive ? 3600 : 1;

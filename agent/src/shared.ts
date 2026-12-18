import "node:process";

export const env = (k: string, fallback?: string): string => {
  const v = process.env[k] ?? fallback;
  if (v === undefined) throw new Error(`Missing ${k}. Copy .env.example to .env (scripts/deploy.sh writes it for you).`);
  return v;
};

export const cfg = {
  rpcUrl: env("RPC_URL", "https://soroban-testnet.stellar.org"),
  passphrase: env("NETWORK_PASSPHRASE", "Test SDF Network ; September 2015"),
  explorer: env("EXPLORER", "https://stellar.expert/explorer/testnet"),
};

/** USDC has 7 decimals on Stellar. */
export const toUnits = (usd: number) => BigInt(Math.round(usd * 1e7));

/** What a merchant asks for in its 402 response. */
export interface PaymentRequirements {
  x402Version: 1;
  accepts: {
    scheme: "shiokuri-vault";
    network: "stellar-testnet";
    payTo: string; // merchant address
    maxAmountRequired: string; // in 7-decimal units
    asset: string; // token contract
    resource: string;
    description: string;
  }[];
}

export const CONTRACT_ERRORS: Record<number, string> = {
  2: "InsufficientFunds",
  6: "NoAgent (leash revoked)",
  7: "MerchantNotAllowed",
  8: "AgentLimitExceeded (daily cap reached)",
};

// Getting a testnet wallet ready, from inside the app, so nobody has to find
// these screens in their wallet: free test XLM (Friendbot), permission to hold
// USDC (a trustline), and a link to Circle's faucet for test USDC.
import { Asset, BASE_FEE, Horizon, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { config } from "./config";
import { walletAddress, walletSign } from "./wallet";

export interface WalletStatus {
  address: string;
  funded: boolean; // the account exists on testnet (has XLM)
  canHoldUsdc: boolean; // has a USDC trustline
  usdc: number;
}

const usdc = () => new Asset("USDC", config.usdcIssuer);
const server = () => new Horizon.Server(config.horizonUrl);

export async function walletStatus(): Promise<WalletStatus> {
  const address = await walletAddress();
  const res = await fetch(`${config.horizonUrl}/accounts/${address}`);
  if (res.status === 404) return { address, funded: false, canHoldUsdc: false, usdc: 0 };
  if (!res.ok) throw new Error(`Couldn't read your wallet (${res.status}).`);
  const acct = await res.json();
  const line = (acct.balances as { asset_code?: string; asset_issuer?: string; balance: string }[]).find(
    (b) => b.asset_code === "USDC" && b.asset_issuer === config.usdcIssuer,
  );
  return { address, funded: true, canHoldUsdc: !!line, usdc: line ? Number(line.balance) : 0 };
}

/** Free test XLM for fees. Testnet only. */
export async function getTestXlm(address: string) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    // Already funded is fine.
    if (!String(body?.detail ?? "").includes("already funded")) throw new Error(body?.detail ?? `Friendbot answered ${res.status}.`);
  }
}

/** Let the wallet hold USDC: one changeTrust transaction, signed in the wallet. */
export async function allowUsdc(address: string) {
  const account = await server().loadAccount(address);
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
    .addOperation(Operation.changeTrust({ asset: usdc() }))
    .setTimeout(180)
    .build();
  const { signedTxXdr } = await walletSign(tx.toXDR());
  await server().submitTransaction(TransactionBuilder.fromXDR(signedTxXdr, config.networkPassphrase));
}

export const usdcFaucet = "https://faucet.circle.com";

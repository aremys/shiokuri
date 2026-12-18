// Create a new vault from the app: deploy the vault contract (already installed
// on testnet) with the family's rules, then lock the school fees pot.
// The sender signs both steps in their own wallet.
import { Asset, contract, StrKey } from "@stellar/stellar-sdk";
import { config } from "./config";
import { walletAddress, walletSign } from "./wallet";

export interface NewVault {
  mum: string;
  dailyLimitUsd: number;
  guardians: string[];
  threshold: number;
  school?: { address: string; due: number };
}

export const validAddress = (a: string) => StrKey.isValidEd25519PublicKey(a.trim()) || StrKey.isValidContract(a.trim());

/** The vault's token: Circle's testnet USDC (its Stellar asset contract). */
export const usdcContract = () => new Asset("USDC", config.usdcIssuer).contractId(config.networkPassphrase);

const toUnits = (usd: number) => BigInt(Math.round(usd * 1e7));

export async function createVault(v: NewVault, onStep: (step: "deploy" | "school" | "done", info?: string) => void): Promise<string> {
  const sender = await walletAddress();
  const opts = {
    rpcUrl: config.rpcUrl,
    networkPassphrase: config.networkPassphrase,
    publicKey: sender,
    signTransaction: walletSign,
  };

  onStep("deploy");
  const deploy = await contract.Client.deploy(
    {
      sender,
      beneficiary: v.mum.trim(),
      token: usdcContract(),
      daily_limit: toUnits(v.dailyLimitUsd),
      guardians: v.guardians.map((g) => g.trim()),
      threshold: v.threshold,
      yield_pool: undefined,
    },
    { ...opts, wasmHash: config.vaultWasmHash },
  );
  const sent = await deploy.signAndSend();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = sent.result as any;
  const id: string = client.options.contractId;

  if (v.school) {
    onStep("school", id);
    client.options.signTransaction = walletSign;
    client.options.publicKey = sender;
    const pot = await client.add_pot({ name: "school", recipient: v.school.address.trim(), due: BigInt(v.school.due) });
    await pot.signAndSend();
  }
  onStep("done", id);
  return id;
}

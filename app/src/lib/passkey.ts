// Mum's wallet is her fingerprint: an OpenZeppelin smart account on Stellar,
// secured by a WebAuthn passkey, via Smart Account Kit. The vault accepts this
// C-address as beneficiary because every vault check is plain `require_auth`.
// Defaults (config.ts) use SDF's testnet deployments and relayer.

import { config } from "./config";

type Kit = {
  contractId: string;
  signAndSubmit(tx: unknown): Promise<{ success: boolean; hash?: string; error?: { message: string } }>;
};

const WALLET_KEY = "shiokuri.passkey.wallet";
let kitPromise: Promise<any> | null = null;

async function makeKit(): Promise<any> {
  const { SmartAccountKit, IndexedDBStorage } = await import("smart-account-kit");
  return new SmartAccountKit({
    rpcUrl: config.rpcUrl,
    networkPassphrase: config.networkPassphrase,
    accountWasmHash: config.accountWasmHash,
    webauthnVerifierAddress: config.webauthnVerifier,
    relayerUrl: config.relayerUrl,
    storage: new IndexedDBStorage(),
  });
}

/** The fingerprint wallet created on this device, if any. */
export async function storedPasskeyWallet(): Promise<string | null> {
  try {
    return localStorage.getItem(WALLET_KEY);
  } catch {
    return null;
  }
}

/** Connected kit: silent restore first, otherwise ask for the passkey. */
export function getPasskeyKit(): Promise<Kit> {
  kitPromise ??= (async () => {
    const kit = await makeKit();
    const restored = await kit.connectWallet();
    if (!restored) await kit.connectWallet({ prompt: true });
    return kit;
  })();
  return kitPromise as Promise<Kit>;
}

/** First-time setup: create and deploy Mum's passkey wallet. Returns its C-address. */
export async function createPasskeyWallet(name: string): Promise<string> {
  const kit = await makeKit();
  const res = await kit.createWallet("Shiokuri", name, { autoSubmit: true });
  if (res.submitResult && !res.submitResult.success) {
    throw new Error(res.submitResult.error?.message ?? "Wallet deployment failed");
  }
  try {
    localStorage.setItem(WALLET_KEY, res.contractId);
  } catch {
    /* ignore */
  }
  kitPromise = Promise.resolve(kit);
  return res.contractId as string;
}

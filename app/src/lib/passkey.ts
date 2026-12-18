// Mum's wallet is her fingerprint: an OpenZeppelin smart account secured by a
// WebAuthn passkey, via Smart Account Kit. The vault accepts this C-address as
// beneficiary because every vault check is plain `require_auth`.
//
// Configure VITE_ACCOUNT_WASM_HASH and VITE_WEBAUTHN_VERIFIER from the kit's
// deployments doc (testnet). Optional VITE_RELAYER_URL sponsors fees so Mum
// never needs XLM.

import { config } from "./config";

type Kit = {
  contractId: string;
  signAndSubmit(tx: unknown): Promise<{ success: boolean; hash?: string; error?: { message: string } }>;
};

let kitPromise: Promise<Kit> | null = null;

export function getPasskeyKit(): Promise<Kit> {
  kitPromise ??= (async () => {
    const { SmartAccountKit, IndexedDBStorage } = await import("smart-account-kit");
    const kit: any = new SmartAccountKit({
      rpcUrl: config.rpcUrl,
      networkPassphrase: config.networkPassphrase,
      accountWasmHash: config.accountWasmHash,
      webauthnVerifierAddress: config.webauthnVerifier,
      relayerUrl: config.relayerUrl,
      storage: new IndexedDBStorage(),
    });
    // Silent restore first; otherwise ask for the passkey.
    const restored = await kit.connectWallet();
    if (!restored) await kit.connectWallet({ prompt: true });
    return kit as Kit;
  })();
  return kitPromise;
}

/** First-time setup: create Mum's passkey wallet. Returns its C-address. */
export async function createPasskeyWallet(name: string): Promise<string> {
  const { SmartAccountKit, IndexedDBStorage } = await import("smart-account-kit");
  const kit: any = new SmartAccountKit({
    rpcUrl: config.rpcUrl,
    networkPassphrase: config.networkPassphrase,
    accountWasmHash: config.accountWasmHash,
    webauthnVerifierAddress: config.webauthnVerifier,
    relayerUrl: config.relayerUrl,
    storage: new IndexedDBStorage(),
  });
  const { contractId } = await kit.createWallet("Shiokuri", name, { autoSubmit: true });
  kitPromise = Promise.resolve(kit);
  return contractId;
}

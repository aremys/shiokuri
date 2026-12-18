// Regular Stellar wallets (Varial, xBull, Albedo, ...) for the sender and guardians.
import { StellarWalletsKit, Networks } from "@creit.tech/stellar-wallets-kit";
import { defaultModules } from "@creit.tech/stellar-wallets-kit/modules/utils";
import { config } from "./config";

let ready = false;
let address: string | null = null;

function init() {
  if (ready) return;
  StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET });
  ready = true;
}

export async function walletAddress(): Promise<string> {
  init();
  if (address) return address;
  ({ address } = await StellarWalletsKit.authModal());
  return address!;
}

export async function walletSign(xdr: string, opts?: { networkPassphrase?: string }) {
  init();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
    networkPassphrase: opts?.networkPassphrase ?? config.networkPassphrase,
    address: await walletAddress(),
  });
  return { signedTxXdr, signerAddress: address! };
}

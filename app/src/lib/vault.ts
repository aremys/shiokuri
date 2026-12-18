import { isLive } from "./config";
import { DemoVault } from "./demoVault";
import type { VaultApi } from "./types";

// Live mode loads the Stellar SDK only when a vault ID is configured,
// so the demo stays light.
function lazyLive(): VaultApi {
  const live = import("./liveVault").then((m) => new m.LiveVault());
  return new Proxy({} as VaultApi, {
    get: (_t, key) => async (...args: unknown[]) => {
      const v = (await live) as unknown as Record<string, (...a: unknown[]) => unknown>;
      return v[key as string](...args);
    },
  });
}

export const vault: VaultApi = isLive ? lazyLive() : new DemoVault();

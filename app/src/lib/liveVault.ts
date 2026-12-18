// Live mode: talks to the deployed vault on Stellar testnet.
// - Reads use simulation (no signature).
// - Mum signs with a passkey smart account (Smart Account Kit) when configured,
//   otherwise with a regular wallet through Stellar Wallets Kit (Varial etc.).
// - Sender and guardians sign with Stellar Wallets Kit.
// - The agent never signs here; it runs as its own process (see /agent).

import { contract } from "@stellar/stellar-sdk";
import { config, DECIMALS, passkeysEnabled } from "./config";
import { addressOf } from "./people";
import {
  VaultError,
  type Role,
  type TxResult,
  type VaultApi,
  type VaultState,
} from "./types";
import { getPasskeyKit } from "./passkey";
import { walletAddress, walletSign } from "./wallet";

const toUnits = (usd: number) => BigInt(Math.round(usd * 1e7));
const fromUnits = (v: bigint | number) => Number(BigInt(v)) / Number(DECIMALS);

type Raw = any; // generated from the on-chain spec at runtime

/** Turn "Error(Contract, #5)" in a failed simulation into a VaultError. */
function asVaultError(e: unknown): never {
  const msg = String((e as Error)?.message ?? e);
  const m = msg.match(/Error\(Contract, #(\d+)\)/);
  if (m) throw new VaultError(Number(m[1]), msg);
  throw e;
}

export class LiveVault implements VaultApi {
  private client(publicKey?: string): Promise<Raw> {
    return contract.Client.from({
      contractId: config.vaultId,
      rpcUrl: config.rpcUrl,
      networkPassphrase: config.networkPassphrase,
      publicKey,
    });
  }

  /** Build, simulate (fails fast on rule violations), sign, send. */
  private async send(role: Role, build: (c: Raw) => Promise<Raw>): Promise<TxResult> {
    try {
      if (role === "mum" && passkeysEnabled && (await this.beneficiary()).startsWith("C")) {
        // Mum's wallet is a passkey smart account: build + simulate with no
        // source account; the kit signs her auth entry with her fingerprint,
        // re-simulates, and the relayer submits and pays the fee.
        const kit = await getPasskeyKit();
        const tx = await build(await this.client());
        const res = await kit.signAndSubmit(tx);
        if (!res.success) asVaultError(new Error(res.error?.message));
        return { hash: res.hash };
      }
      const pk = await walletAddress();
      const c = await this.client(pk);
      c.options.signTransaction = walletSign;
      const tx = await build(c);
      const sent = await tx.signAndSend();
      return { hash: sent.sendTransactionResponse?.hash };
    } catch (e) {
      asVaultError(e);
    }
  }

  private _beneficiary?: string;
  private async beneficiary(): Promise<string> {
    this._beneficiary ??= (await this.state()).beneficiary;
    return this._beneficiary;
  }

  async state(): Promise<VaultState> {
    const c = await this.client();
    const { result: s } = await c.state();
    // The SDK returns a Soroban Map as an array of [key, value] pairs.
    const potEntries: [string, Raw][] = Array.isArray(s.pots)
      ? s.pots
      : s.pots instanceof Map
        ? [...s.pots.entries()]
        : Object.entries(s.pots ?? {});
    const pots = potEntries.map(([name, p]) => ({
      name: String(name),
      recipient: p.recipient,
      balance: fromUnits(p.balance),
      due: Number(p.due ?? 0),
      supplied: fromUnits(p.supplied ?? 0),
    }));
    const growthEntries: [string, Raw][] = Array.isArray(s.growth)
      ? s.growth
      : s.growth instanceof Map
        ? [...s.growth.entries()]
        : Object.entries(s.growth ?? {});
    const agent = s.agent[0];
    const req = s.request[0];
    return {
      sender: s.sender,
      beneficiary: s.beneficiary,
      allowance: fromUnits(s.allowance),
      dailyLimit: fromUnits(s.daily_limit),
      spentToday: fromUnits(s.spent_today),
      emergency: fromUnits(s.emergency),
      guardians: s.guardians,
      threshold: s.threshold,
      pots,
      agent: agent
        ? { address: agent.address, dailyLimit: fromUnits(agent.daily_limit), merchants: agent.merchants }
        : null,
      agentSpentToday: fromUnits(s.agent_spent_today),
      request: req ? { to: req.to, amount: fromUnits(req.amount), approvals: req.approvals } : null,
      yieldPool: s.yield_pool?.[0] ?? null,
      growth: Object.fromEntries(growthEntries.map(([n, v]) => [String(n), fromUnits(v)])),
    };
  }

  spend(to: string, amount: number) {
    return this.send("mum", (c) => c.spend({ to: addressOf(to), amount: toUnits(amount) }));
  }

  payPot(pot: string, to: string, amount: number) {
    return this.send("mum", (c) =>
      c.pay_pot({ name: pot, to: addressOf(to), amount: toUnits(amount) }),
    );
  }

  async agentPay(): Promise<TxResult> {
    throw new Error("In live mode the agent signs for itself. Run `npm run agent` in /agent.");
  }

  revokeAgent(by: Role) {
    return this.send(by, async (c) => {
      const s = await this.state();
      return c.revoke_agent({ by: by === "mum" ? s.beneficiary : s.sender });
    });
  }

  setAgent(agent: string, dailyLimit: number, merchants: string[]) {
    return this.send("sender", (c) =>
      c.set_agent({
        agent: addressOf(agent),
        daily_limit: toUnits(dailyLimit),
        merchants: merchants.map(addressOf),
      }),
    );
  }

  setDailyLimit(limit: number) {
    return this.send("sender", (c) => c.set_daily_limit({ daily_limit: toUnits(limit) }));
  }

  requestEmergency(to: string, amount: number) {
    return this.send("mum", (c) =>
      c.request_emergency({ to: addressOf(to), amount: toUnits(amount) }),
    );
  }

  growPot(name: string) {
    return this.send("mum", (c) => c.grow_pot({ name }));
  }

  stopGrowing(name: string) {
    return this.send("mum", (c) => c.stop_growing({ name }));
  }

  approveEmergency(guardian: string) {
    return this.send("guardian", (c) => c.approve_emergency({ guardian: addressOf(guardian) }));
  }
}

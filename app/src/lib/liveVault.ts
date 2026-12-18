// Live mode: talks to the deployed vault on Stellar testnet.
// - Reads use simulation (no signature).
// - Mum signs with a passkey smart account (Smart Account Kit) when configured,
//   otherwise with a regular wallet through Stellar Wallets Kit (Varial etc.).
// - Sender and guardians sign with Stellar Wallets Kit.
// - The agent never signs here; it runs as its own process (see /agent).

import { Asset, contract } from "@stellar/stellar-sdk";
import { config, DECIMALS, passkeysEnabled } from "./config";
import { addressOf } from "./people";
import {
  VaultError,
  type Payment,
  type Role,
  type TxResult,
  type VaultApi,
  type VaultState,
} from "./types";
import { getPasskeyKit } from "./passkey";
import { walletAddress, walletSign } from "./wallet";

/** The SDK returns a Soroban Map as an array of [key, value] pairs (or a Map). */
const pairs = (m: Raw): [string, Raw][] => (Array.isArray(m) ? m : m instanceof Map ? [...m.entries()] : Object.entries(m ?? {}));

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
      token: s.token,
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
      changes: Object.fromEntries(
        pairs(s.changes).map(([n, c]) => [
          String(n),
          { newRecipient: c.new_recipient, proposedBy: c.proposed_by, approvedBy: c.approved_by?.[0] ?? null, readyAt: Number(c.ready_at ?? 0) },
        ]),
      ),
      payments: (s.payments ?? []).map((p: Raw) => ({
        at: Number(p.at),
        kind: String(p.kind) as Payment["kind"],
        to: p.to,
        amount: fromUnits(p.amount),
        note: String(p.note ?? ""),
      })),
    };
  }

  /** Add money from the connected wallet into one part of the vault. */
  fund(target: string, amount: number) {
    const t =
      target === "allowance"
        ? { tag: "Allowance", values: undefined }
        : target === "emergency"
          ? { tag: "Emergency", values: undefined }
          : { tag: "Pot", values: [target] };
    return this.send("sender", (c) => c.fund({ from: c.options.publicKey, target: t, amount: toUnits(amount) }));
  }

  /** The connected wallet's balance of the vault's token, from Horizon. */
  async walletBalance(): Promise<number | null> {
    try {
      const [who, s] = await Promise.all([walletAddress(), this.state()]);
      const res = await fetch(`${config.horizonUrl}/accounts/${who}`);
      if (!res.ok) return 0;
      const acct = await res.json();
      const line = (acct.balances as { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string }[]).find(
        (b) => b.asset_code && b.asset_issuer && new Asset(b.asset_code, b.asset_issuer).contractId(config.networkPassphrase) === s.token,
      );
      return line ? Number(line.balance) : 0;
    } catch {
      return null;
    }
  }

  spend(to: string, amount: number, note: string) {
    return this.send("mum", (c) => c.spend({ to: addressOf(to), amount: toUnits(amount), note }));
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

  approveEmergency(guardian: string, to: string, amount: number) {
    return this.send("guardian", (c) =>
      c.approve_emergency({ guardian: addressOf(guardian), to: addressOf(to), amount: toUnits(amount) }),
    );
  }

  /** "mum" and "sender" map to the vault's own addresses; anything else is a guardian key. */
  private async who(by: string): Promise<{ role: Role; address: string }> {
    const s = await this.state();
    if (by === "mum") return { role: "mum", address: s.beneficiary };
    if (by === "sender") return { role: "sender", address: s.sender };
    return { role: "guardian", address: addressOf(by) };
  }

  async proposeRecipient(by: string, pot: string, newRecipient: string) {
    const w = await this.who(by);
    return this.send(w.role, (c) => c.propose_recipient({ by: w.address, name: pot, new_recipient: addressOf(newRecipient) }));
  }

  async approveRecipient(by: string, pot: string, newRecipient: string) {
    const w = await this.who(by);
    return this.send(w.role, (c) => c.approve_recipient({ by: w.address, name: pot, new_recipient: addressOf(newRecipient) }));
  }

  async cancelRecipient(by: string, pot: string) {
    const w = await this.who(by);
    return this.send(w.role, (c) => c.cancel_recipient({ by: w.address, name: pot }));
  }

  applyRecipient(pot: string) {
    // Anyone can apply a ready change; the sender's wallet pays the fee.
    return this.send("sender", (c) => c.apply_recipient({ name: pot }));
  }
}

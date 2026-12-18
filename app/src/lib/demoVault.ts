// Demo mode: an in-browser copy of the vault that enforces the SAME rules,
// in the same order, with the same error codes as contracts/shiokuri_vault.
// Used when no VITE_VAULT_ID is set, so the app is clickable without a wallet.

import { VaultError, type Role, type TxResult, type VaultApi, type VaultState } from "./types";
import { GUARDIANS } from "./people";
import { approveWithFingerprint } from "./fingerprint";

/** How the last Mum action was approved (shown in the success message). */
export const approval: { last: "approved" | "unavailable" | null } = { last: null };

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Demo-only: a variable rate around today's Blend USDC level, and a fast clock
 * so growth is visible. 1 real second = 1 day. Live mode reads the real pool. */
export const DEMO_APY = 0.049;
const DEMO_DAY_MS = 1000;
const now = () => Math.floor(Date.now() / 1000);

function initial(): VaultState {
  return {
    sender: "ngozi",
    beneficiary: "mum",
    allowance: 100,
    dailyLimit: 10,
    spentToday: 0,
    emergency: 200,
    guardians: [...GUARDIANS],
    threshold: 2,
    pots: [{ name: "school", recipient: "school", balance: 300, due: now() + 90 * 86400, supplied: 0 }],
    agent: { address: "agent", dailyLimit: 5, merchants: ["dataplug", "powerhub"] },
    agentSpentToday: 0,
    request: null,
    yieldPool: "blend",
    growth: {},
  };
}

export class DemoVault implements VaultApi {
  private s: VaultState = initial();
  private growSince: Record<string, number> = {};

  private earned(name: string) {
    const pot = this.s.pots.find((p) => p.name === name);
    if (!pot?.supplied || !this.growSince[name]) return 0;
    const days = (Date.now() - this.growSince[name]) / DEMO_DAY_MS;
    return pot.supplied * DEMO_APY * (days / 365);
  }

  private bringHome(name: string) {
    const pot = this.s.pots.find((p) => p.name === name)!;
    this.s.allowance += this.earned(name);
    pot.supplied = 0;
    delete this.growSince[name];
  }

  private async tx<T>(fn: () => T): Promise<TxResult> {
    await delay(650); // feels like a ledger close
    fn();
    return {};
  }

  /** Mum's fingerprint, asked before the rules run (like signing on-chain). */
  private async mum<T>(fn: () => Promise<T>): Promise<T> {
    approval.last = await approveWithFingerprint();
    return fn();
  }

  private positive(n: number) {
    if (!(n > 0)) throw new VaultError(1);
  }

  async state() {
    const out = structuredClone(this.s);
    out.growth = Object.fromEntries(Object.keys(this.growSince).map((n) => [n, this.earned(n)]));
    return out;
  }

  reset() {
    this.s = initial();
  }

  spend(_to: string, amount: number) {
    return this.mum(() => this.tx(() => {
      this.positive(amount);
      if (this.s.spentToday + amount > this.s.dailyLimit) throw new VaultError(3);
      if (amount > this.s.allowance) throw new VaultError(2);
      this.s.spentToday += amount;
      this.s.allowance -= amount;
    }));
  }

  payPot(name: string, to: string, amount: number) {
    return this.mum(() => this.tx(() => {
      this.positive(amount);
      const pot = this.s.pots.find((p) => p.name === name);
      if (!pot) throw new VaultError(4);
      if (to !== pot.recipient) throw new VaultError(5);
      if (amount > pot.balance) throw new VaultError(2);
      if (pot.supplied > 0) this.bringHome(name);
      pot.balance -= amount;
    }));
  }

  agentPay(merchant: string, amount: number) {
    return this.tx(() => {
      const a = this.s.agent;
      if (!a) throw new VaultError(6);
      this.positive(amount);
      if (!a.merchants.includes(merchant)) throw new VaultError(7);
      if (this.s.agentSpentToday + amount > a.dailyLimit) throw new VaultError(8);
      if (amount > this.s.allowance) throw new VaultError(2);
      this.s.agentSpentToday += amount;
      this.s.allowance -= amount;
    });
  }

  revokeAgent(by: Role) {
    const run = () => this.tx(() => {
      if (!this.s.agent) throw new VaultError(6);
      this.s.agent = null;
    });
    return by === "mum" ? this.mum(run) : run();
  }

  setAgent(agent: string, dailyLimit: number, merchants: string[]) {
    return this.tx(() => {
      this.positive(dailyLimit);
      this.s.agent = { address: agent, dailyLimit, merchants };
    });
  }

  setDailyLimit(limit: number) {
    return this.tx(() => {
      this.positive(limit);
      this.s.dailyLimit = limit;
    });
  }

  growPot(name: string) {
    return this.mum(() => this.tx(() => {
      const pot = this.s.pots.find((p) => p.name === name);
      if (!pot) throw new VaultError(4);
      if (!pot.due || now() + 7 * 86400 >= pot.due) throw new VaultError(16);
      const idle = pot.balance - pot.supplied;
      if (idle <= 0) throw new VaultError(17);
      pot.supplied += idle;
      this.growSince[name] = Date.now();
    }));
  }

  stopGrowing(name: string) {
    return this.mum(() => this.tx(() => {
      const pot = this.s.pots.find((p) => p.name === name);
      if (!pot) throw new VaultError(4);
      if (!pot.supplied) throw new VaultError(18);
      this.bringHome(name);
    }));
  }

  requestEmergency(to: string, amount: number) {
    return this.mum(() => this.tx(() => {
      this.positive(amount);
      if (amount > this.s.emergency) throw new VaultError(2);
      this.s.request = { to, amount, approvals: [] };
    }));
  }

  approveEmergency(guardian: string) {
    return this.tx(() => {
      if (!this.s.guardians.includes(guardian)) throw new VaultError(9);
      const r = this.s.request;
      if (!r) throw new VaultError(11);
      if (r.approvals.includes(guardian)) throw new VaultError(10);
      r.approvals.push(guardian);
      if (r.approvals.length >= this.s.threshold) {
        this.s.emergency -= r.amount;
        this.s.request = null;
      }
    });
  }
}

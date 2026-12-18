// Demo mode: an in-browser copy of the vault that enforces the SAME rules,
// in the same order, with the same error codes as contracts/shiokuri_vault.
// Used when no VITE_VAULT_ID is set, so the app is clickable without a wallet.

import { VaultError, type Role, type TxResult, type VaultApi, type VaultState } from "./types";
import { GUARDIANS } from "./people";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
    pots: [{ name: "school", recipient: "school", balance: 300 }],
    agent: { address: "agent", dailyLimit: 5, merchants: ["dataplug", "powerhub"] },
    agentSpentToday: 0,
    request: null,
  };
}

export class DemoVault implements VaultApi {
  private s: VaultState = initial();

  private async tx<T>(fn: () => T): Promise<TxResult> {
    await delay(650); // feels like a ledger close
    fn();
    return {};
  }

  private positive(n: number) {
    if (!(n > 0)) throw new VaultError(1);
  }

  async state() {
    return structuredClone(this.s);
  }

  reset() {
    this.s = initial();
  }

  spend(_to: string, amount: number) {
    return this.tx(() => {
      this.positive(amount);
      if (this.s.spentToday + amount > this.s.dailyLimit) throw new VaultError(3);
      if (amount > this.s.allowance) throw new VaultError(2);
      this.s.spentToday += amount;
      this.s.allowance -= amount;
    });
  }

  payPot(name: string, to: string, amount: number) {
    return this.tx(() => {
      this.positive(amount);
      const pot = this.s.pots.find((p) => p.name === name);
      if (!pot) throw new VaultError(4);
      if (to !== pot.recipient) throw new VaultError(5);
      if (amount > pot.balance) throw new VaultError(2);
      pot.balance -= amount;
    });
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

  revokeAgent(_by: Role) {
    return this.tx(() => {
      if (!this.s.agent) throw new VaultError(6);
      this.s.agent = null;
    });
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

  requestEmergency(to: string, amount: number) {
    return this.tx(() => {
      this.positive(amount);
      if (amount > this.s.emergency) throw new VaultError(2);
      this.s.request = { to, amount, approvals: [] };
    });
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

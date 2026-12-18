// Mirrors the contract's VaultState, with amounts as plain USDC numbers for display.

export type Role = "mum" | "sender" | "guardian";

export interface Pot {
  name: string;
  recipient: string;
  balance: number;
  /** When the money is needed, unix seconds (0 = no date). */
  due: number;
  /** Principal currently lent to Blend (0 = not growing). */
  supplied: number;
}

export interface AgentLeash {
  address: string;
  dailyLimit: number;
  merchants: string[];
}

export interface EmergencyRequest {
  to: string;
  amount: number;
  approvals: string[];
}

export interface VaultState {
  sender: string;
  beneficiary: string;
  allowance: number;
  dailyLimit: number;
  spentToday: number;
  emergency: number;
  guardians: string[];
  threshold: number;
  pots: Pot[];
  agent: AgentLeash | null;
  agentSpentToday: number;
  request: EmergencyRequest | null;
  /** Blend pool the vault may lend to, if growing is available. */
  yieldPool: string | null;
  /** Interest earned so far by each growing pot. */
  growth: Record<string, number>;
}

/** Contract error codes, same numbers as `enum Error` in the vault. */
export const ERRORS: Record<number, { name: string; human: string }> = {
  1: { name: "InvalidAmount", human: "Amount must be more than zero." },
  2: { name: "InsufficientFunds", human: "Not enough money in that part of the vault." },
  3: { name: "DailyLimitExceeded", human: "That would go past today's allowance." },
  4: { name: "PotNotFound", human: "That pot doesn't exist." },
  5: { name: "RecipientLocked", human: "This pot can only pay its locked recipient." },
  6: { name: "NoAgent", human: "No agent is allowed to spend right now." },
  7: { name: "MerchantNotAllowed", human: "The agent can't pay this merchant." },
  8: { name: "AgentLimitExceeded", human: "The agent hit its daily spending cap." },
  9: { name: "NotGuardian", human: "Only family guardians can approve." },
  10: { name: "AlreadyApproved", human: "You already approved this request." },
  11: { name: "NoEmergencyRequest", human: "There's no open emergency request." },
  12: { name: "BadThreshold", human: "Approval threshold is invalid." },
  13: { name: "NotAuthorized", human: "You're not allowed to do that." },
  14: { name: "PotExists", human: "A pot with that name already exists." },
  15: { name: "NoYieldPool", human: "Growing isn't available for this vault." },
  16: { name: "TooCloseToDue", human: "Too close to the due date to start growing." },
  17: { name: "NothingToGrow", human: "There's no idle money in this pot to grow." },
  18: { name: "NotGrowing", human: "This pot isn't growing." },
  19: { name: "NotUnlockableYet", human: "It comes home automatically 7 days before it's due." },
};

export class VaultError extends Error {
  constructor(public code: number, public detail?: string) {
    super(ERRORS[code]?.human ?? `Contract error ${code}`);
  }
  get name() {
    return ERRORS[this.code]?.name ?? "ContractError";
  }
}

export interface TxResult {
  hash?: string; // set in live mode
}

export type Activity = {
  id: string;
  at: number;
  kind: "spend" | "pot" | "agent" | "fund" | "sos" | "blocked" | "revoke" | "grow";
  title: string;
  amount?: number;
  ok: boolean;
  hash?: string;
  note?: string;
};

/** Everything the screens can do. Demo and live implementations both satisfy this. */
export interface VaultApi {
  state(): Promise<VaultState>;
  spend(to: string, amount: number): Promise<TxResult>;
  payPot(pot: string, to: string, amount: number): Promise<TxResult>;
  agentPay(merchant: string, amount: number): Promise<TxResult>;
  revokeAgent(by: Role): Promise<TxResult>;
  setAgent(agent: string, dailyLimit: number, merchants: string[]): Promise<TxResult>;
  setDailyLimit(limit: number): Promise<TxResult>;
  requestEmergency(to: string, amount: number): Promise<TxResult>;
  approveEmergency(guardian: string): Promise<TxResult>;
  growPot(name: string): Promise<TxResult>;
  stopGrowing(name: string): Promise<TxResult>;
}

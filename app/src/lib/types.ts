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

/** A proposed new recipient for a locked pot (two people + a 48-hour wait). */
export interface RecipientChange {
  newRecipient: string;
  proposedBy: string;
  approvedBy: string | null;
  /** Unix seconds when it can take effect; 0 until a second person approves. */
  readyAt: number;
}

/** One payment out of the vault, from the on-chain record. */
export interface Payment {
  at: number;
  kind: "spend" | "pot" | "agent" | "sos" | "reclaim";
  to: string;
  amount: number;
  note: string;
}

/** Where added money goes: "allowance", "emergency", or a pot's name. */
export type FundTarget = string;

export interface VaultState {
  sender: string;
  /** The token the vault holds (a Stellar asset contract). */
  token: string;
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
  /** Pending recipient changes, by pot name. */
  changes: Record<string, RecipientChange>;
  /** The last 30 payments out, oldest first. */
  payments: Payment[];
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
  20: { name: "ChangePending", human: "A change to this account is already waiting." },
  21: { name: "NoPendingChange", human: "There's no account change waiting." },
  22: { name: "ChangeNotReady", human: "The change needs a second person, then 48 hours, before it takes effect." },
  23: { name: "NotMember", human: "Only family in this vault can do that." },
  24: { name: "RequestChanged", human: "The request changed after you looked at it. Check it again." },
  25: { name: "NoteTooLong", human: "Keep the note under 64 characters." },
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
  kind: "spend" | "pot" | "agent" | "fund" | "sos" | "blocked" | "revoke" | "grow" | "change";
  title: string;
  amount?: number;
  ok: boolean;
  hash?: string;
  note?: string;
};

/** Everything the screens can do. Demo and live implementations both satisfy this. */
export interface VaultApi {
  state(): Promise<VaultState>;
  spend(to: string, amount: number, note: string): Promise<TxResult>;
  /** Anyone can add money; the sender usually does, from their own wallet. */
  fund(target: FundTarget, amount: number): Promise<TxResult>;
  /** USDC in the connected wallet that can go into this vault (null if unknown). */
  walletBalance(): Promise<number | null>;
  payPot(pot: string, to: string, amount: number): Promise<TxResult>;
  agentPay(merchant: string, amount: number): Promise<TxResult>;
  revokeAgent(by: Role): Promise<TxResult>;
  setAgent(agent: string, dailyLimit: number, merchants: string[]): Promise<TxResult>;
  setDailyLimit(limit: number): Promise<TxResult>;
  requestEmergency(to: string, amount: number): Promise<TxResult>;
  approveEmergency(guardian: string, to: string, amount: number): Promise<TxResult>;
  /** `by` is "mum", "sender", or a guardian key. */
  proposeRecipient(by: string, pot: string, newRecipient: string): Promise<TxResult>;
  approveRecipient(by: string, pot: string, newRecipient: string): Promise<TxResult>;
  cancelRecipient(by: string, pot: string): Promise<TxResult>;
  applyRecipient(pot: string): Promise<TxResult>;
  growPot(name: string): Promise<TxResult>;
  stopGrowing(name: string): Promise<TxResult>;
}

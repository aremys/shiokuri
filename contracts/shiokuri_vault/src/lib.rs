#![no_std]
//! Shiokuri (仕送り) vault — money sent home, with rules attached.
//!
//! One vault per family. The *sender* (the relative abroad) funds it and sets
//! the rules. The *beneficiary* (e.g. Mum) spends from it. Rules enforced here:
//!
//! * **Daily allowance** — free spending capped per day.
//! * **Locked pots** — money that can only ever be paid to one recipient
//!   (school fees → the school's wallet).
//! * **Emergency fund** — released only when M of N guardians approve.
//! * **Agent leash** — an AI agent may pay bills, but only to allow-listed
//!   merchants and under its own daily cap. The sender or beneficiary can
//!   revoke it at any time.
//!
//! Any Stellar address works as beneficiary, guardian or agent, including
//! passkey smart accounts (C-addresses), because every check is `require_auth`.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, Env, Map, Symbol, Vec,
};

const DAY: u64 = 86_400;
// Keep instance storage alive for ~30 days of ledgers on every write.
const BUMP_THRESHOLD: u32 = 17_280 * 7;
const BUMP_TO: u32 = 17_280 * 30;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InsufficientFunds = 2,
    DailyLimitExceeded = 3,
    PotNotFound = 4,
    RecipientLocked = 5,
    NoAgent = 6,
    MerchantNotAllowed = 7,
    AgentLimitExceeded = 8,
    NotGuardian = 9,
    AlreadyApproved = 10,
    NoEmergencyRequest = 11,
    BadThreshold = 12,
    NotAuthorized = 13,
    PotExists = 14,
}

/// Money locked to a single recipient.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pot {
    pub recipient: Address,
    pub balance: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Agent {
    pub address: Address,
    pub daily_limit: i128,
    pub merchants: Vec<Address>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EmergencyRequest {
    pub to: Address,
    pub amount: i128,
    pub approvals: Vec<Address>,
}

/// Where funded money goes.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Target {
    Allowance,
    Emergency,
    Pot(Symbol),
}

/// Everything the app needs to draw the home screen, in one call.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultState {
    pub sender: Address,
    pub beneficiary: Address,
    pub token: Address,
    pub allowance: i128,
    pub daily_limit: i128,
    pub spent_today: i128,
    pub emergency: i128,
    pub guardians: Vec<Address>,
    pub threshold: u32,
    pub pots: Map<Symbol, Pot>,
    /// Empty when no agent is set, otherwise exactly one.
    pub agent: Vec<Agent>,
    pub agent_spent_today: i128,
    /// Empty when no emergency request is open, otherwise exactly one.
    pub request: Vec<EmergencyRequest>,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Sender,
    Beneficiary,
    Token,
    Allowance,
    DailyLimit,
    Emergency,
    Guardians,
    Threshold,
    Pots,
    Agent,
    Request,
    /// (who, day) -> amount spent that day. Temporary storage: expires on its own.
    Spent(Address, u64),
}

// ---------- events (feed the app's activity list) ----------

#[contractevent(topics = ["funded"], data_format = "single-value")]
pub struct Funded {
    #[topic]
    pub target: Target,
    pub amount: i128,
}

#[contractevent(topics = ["spent"], data_format = "vec")]
pub struct Spent {
    #[topic]
    pub to: Address,
    pub amount: i128,
    pub spent_today: i128,
}

#[contractevent(topics = ["pot_paid"], data_format = "vec")]
pub struct PotPaid {
    #[topic]
    pub pot: Symbol,
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["agent_paid"], data_format = "vec")]
pub struct AgentPaid {
    #[topic]
    pub merchant: Address,
    pub amount: i128,
    pub spent_today: i128,
}

#[contractevent(topics = ["agent_set"], data_format = "single-value")]
pub struct AgentSet {
    #[topic]
    pub agent: Address,
    pub daily_limit: i128,
}

#[contractevent(topics = ["agent_revoked"], data_format = "single-value")]
pub struct AgentRevoked {
    #[topic]
    pub by: Address,
    pub agent: Address,
}

#[contractevent(topics = ["sos_asked"], data_format = "vec")]
pub struct EmergencyRequested {
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["sos_approved"], data_format = "vec")]
pub struct EmergencyApproved {
    #[topic]
    pub guardian: Address,
    pub approvals: u32,
    pub threshold: u32,
}

#[contractevent(topics = ["sos_released"], data_format = "vec")]
pub struct EmergencyReleased {
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contract]
pub struct ShiokuriVault;

// ---------- helpers ----------

fn bump(env: &Env) {
    env.storage().instance().extend_ttl(BUMP_THRESHOLD, BUMP_TO);
}

fn get<V: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, k: &Key) -> V {
    env.storage().instance().get(k).unwrap()
}

fn set<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, k: &Key, v: &V) {
    env.storage().instance().set(k, v);
}

fn positive(env: &Env, amount: i128) {
    if amount <= 0 {
        panic_with_error!(env, Error::InvalidAmount);
    }
}

fn today(env: &Env) -> u64 {
    env.ledger().timestamp() / DAY
}

fn spent_today(env: &Env, who: &Address) -> i128 {
    env.storage()
        .temporary()
        .get(&Key::Spent(who.clone(), today(env)))
        .unwrap_or(0)
}

/// Add `amount` to today's spending for `who`; fail if it would pass `limit`.
fn charge(env: &Env, who: &Address, amount: i128, limit: i128, err: Error) -> i128 {
    let key = Key::Spent(who.clone(), today(env));
    let new_total = spent_today(env, who) + amount;
    if new_total > limit {
        panic_with_error!(env, err);
    }
    env.storage().temporary().set(&key, &new_total);
    env.storage().temporary().extend_ttl(&key, 17_280 * 2, 17_280 * 2);
    new_total
}

fn take_allowance(env: &Env, amount: i128) {
    let bal: i128 = get(env, &Key::Allowance);
    if amount > bal {
        panic_with_error!(env, Error::InsufficientFunds);
    }
    set(env, &Key::Allowance, &(bal - amount));
}

fn pay_out(env: &Env, to: &Address, amount: i128) {
    let token: Address = get(env, &Key::Token);
    token::Client::new(env, &token).transfer(&env.current_contract_address(), to, &amount);
}

#[contractimpl]
impl ShiokuriVault {
    /// Create a family vault.
    pub fn __constructor(
        env: Env,
        sender: Address,
        beneficiary: Address,
        token: Address,
        daily_limit: i128,
        guardians: Vec<Address>,
        threshold: u32,
    ) {
        positive(&env, daily_limit);
        if threshold == 0 || threshold > guardians.len() {
            panic_with_error!(&env, Error::BadThreshold);
        }
        set(&env, &Key::Sender, &sender);
        set(&env, &Key::Beneficiary, &beneficiary);
        set(&env, &Key::Token, &token);
        set(&env, &Key::DailyLimit, &daily_limit);
        set(&env, &Key::Guardians, &guardians);
        set(&env, &Key::Threshold, &threshold);
        set(&env, &Key::Allowance, &0i128);
        set(&env, &Key::Emergency, &0i128);
        set(&env, &Key::Pots, &Map::<Symbol, Pot>::new(&env));
        bump(&env);
    }

    // ----- sender: rules and money in -----

    /// Create a pot whose money can only ever go to `recipient`.
    pub fn add_pot(env: Env, name: Symbol, recipient: Address) {
        let sender: Address = get(&env, &Key::Sender);
        sender.require_auth();
        let mut pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
        if pots.contains_key(name.clone()) {
            panic_with_error!(&env, Error::PotExists);
        }
        pots.set(name, Pot { recipient, balance: 0 });
        set(&env, &Key::Pots, &pots);
        bump(&env);
    }

    /// Move `amount` of the vault token from `from` into a part of the vault.
    /// Anyone can top up (e.g. several relatives abroad).
    pub fn fund(env: Env, from: Address, target: Target, amount: i128) {
        from.require_auth();
        positive(&env, amount);
        let token: Address = get(&env, &Key::Token);
        token::Client::new(&env, &token).transfer(&from, env.current_contract_address(), &amount);
        match target.clone() {
            Target::Allowance => {
                let b: i128 = get(&env, &Key::Allowance);
                set(&env, &Key::Allowance, &(b + amount));
            }
            Target::Emergency => {
                let b: i128 = get(&env, &Key::Emergency);
                set(&env, &Key::Emergency, &(b + amount));
            }
            Target::Pot(name) => {
                let mut pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
                let mut pot = pots
                    .get(name.clone())
                    .unwrap_or_else(|| panic_with_error!(&env, Error::PotNotFound));
                pot.balance += amount;
                pots.set(name, pot);
                set(&env, &Key::Pots, &pots);
            }
        }
        Funded { target, amount }.publish(&env);
        bump(&env);
    }

    pub fn set_daily_limit(env: Env, daily_limit: i128) {
        let sender: Address = get(&env, &Key::Sender);
        sender.require_auth();
        positive(&env, daily_limit);
        set(&env, &Key::DailyLimit, &daily_limit);
        bump(&env);
    }

    /// Give an AI agent a leash: who it may pay, and how much per day.
    pub fn set_agent(env: Env, agent: Address, daily_limit: i128, merchants: Vec<Address>) {
        let sender: Address = get(&env, &Key::Sender);
        sender.require_auth();
        positive(&env, daily_limit);
        set(
            &env,
            &Key::Agent,
            &Agent { address: agent.clone(), daily_limit, merchants },
        );
        AgentSet { agent, daily_limit }.publish(&env);
        bump(&env);
    }

    /// Sender or beneficiary can cut the agent off instantly.
    pub fn revoke_agent(env: Env, by: Address) {
        by.require_auth();
        let sender: Address = get(&env, &Key::Sender);
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        if by != sender && by != beneficiary {
            panic_with_error!(&env, Error::NotAuthorized);
        }
        let agent: Agent = env
            .storage()
            .instance()
            .get(&Key::Agent)
            .unwrap_or_else(|| panic_with_error!(&env, Error::NoAgent));
        env.storage().instance().remove(&Key::Agent);
        AgentRevoked { by, agent: agent.address }.publish(&env);
        bump(&env);
    }

    /// Sender can pull unspent allowance back.
    pub fn reclaim(env: Env, amount: i128) {
        let sender: Address = get(&env, &Key::Sender);
        sender.require_auth();
        positive(&env, amount);
        take_allowance(&env, amount);
        pay_out(&env, &sender, amount);
        bump(&env);
    }

    // ----- beneficiary: spending -----

    /// Spend from the daily allowance, to anyone.
    pub fn spend(env: Env, to: Address, amount: i128) {
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        beneficiary.require_auth();
        positive(&env, amount);
        let limit: i128 = get(&env, &Key::DailyLimit);
        let total = charge(&env, &beneficiary, amount, limit, Error::DailyLimitExceeded);
        take_allowance(&env, amount);
        pay_out(&env, &to, amount);
        Spent { to, amount, spent_today: total }.publish(&env);
        bump(&env);
    }

    /// Pay from a locked pot. `to` must be the pot's recipient, or it fails.
    pub fn pay_pot(env: Env, name: Symbol, to: Address, amount: i128) {
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        beneficiary.require_auth();
        positive(&env, amount);
        let mut pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
        let mut pot = pots
            .get(name.clone())
            .unwrap_or_else(|| panic_with_error!(&env, Error::PotNotFound));
        if to != pot.recipient {
            panic_with_error!(&env, Error::RecipientLocked);
        }
        if amount > pot.balance {
            panic_with_error!(&env, Error::InsufficientFunds);
        }
        pot.balance -= amount;
        pots.set(name.clone(), pot);
        set(&env, &Key::Pots, &pots);
        pay_out(&env, &to, amount);
        PotPaid { pot: name, to, amount }.publish(&env);
        bump(&env);
    }

    // ----- agent: bills on a leash -----

    /// The agent pays an allow-listed merchant, within its own daily cap.
    /// Draws from the allowance but does not use up the beneficiary's daily limit.
    pub fn agent_pay(env: Env, merchant: Address, amount: i128) {
        let agent: Agent = env
            .storage()
            .instance()
            .get(&Key::Agent)
            .unwrap_or_else(|| panic_with_error!(&env, Error::NoAgent));
        agent.address.require_auth();
        positive(&env, amount);
        if !agent.merchants.contains(&merchant) {
            panic_with_error!(&env, Error::MerchantNotAllowed);
        }
        let total = charge(
            &env,
            &agent.address,
            amount,
            agent.daily_limit,
            Error::AgentLimitExceeded,
        );
        take_allowance(&env, amount);
        pay_out(&env, &merchant, amount);
        AgentPaid { merchant, amount, spent_today: total }.publish(&env);
        bump(&env);
    }

    // ----- emergency: M of N guardians -----

    pub fn request_emergency(env: Env, to: Address, amount: i128) {
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        beneficiary.require_auth();
        positive(&env, amount);
        let bal: i128 = get(&env, &Key::Emergency);
        if amount > bal {
            panic_with_error!(&env, Error::InsufficientFunds);
        }
        set(
            &env,
            &Key::Request,
            &EmergencyRequest { to: to.clone(), amount, approvals: Vec::new(&env) },
        );
        EmergencyRequested { to, amount }.publish(&env);
        bump(&env);
    }

    /// A guardian approves. When approvals reach the threshold, money moves.
    pub fn approve_emergency(env: Env, guardian: Address) {
        guardian.require_auth();
        let guardians: Vec<Address> = get(&env, &Key::Guardians);
        if !guardians.contains(&guardian) {
            panic_with_error!(&env, Error::NotGuardian);
        }
        let mut req: EmergencyRequest = env
            .storage()
            .instance()
            .get(&Key::Request)
            .unwrap_or_else(|| panic_with_error!(&env, Error::NoEmergencyRequest));
        if req.approvals.contains(&guardian) {
            panic_with_error!(&env, Error::AlreadyApproved);
        }
        req.approvals.push_back(guardian.clone());
        let threshold: u32 = get(&env, &Key::Threshold);
        EmergencyApproved { guardian, approvals: req.approvals.len(), threshold }.publish(&env);

        if req.approvals.len() >= threshold {
            let bal: i128 = get(&env, &Key::Emergency);
            if req.amount > bal {
                panic_with_error!(&env, Error::InsufficientFunds);
            }
            set(&env, &Key::Emergency, &(bal - req.amount));
            env.storage().instance().remove(&Key::Request);
            pay_out(&env, &req.to, req.amount);
            EmergencyReleased { to: req.to, amount: req.amount }.publish(&env);
        } else {
            set(&env, &Key::Request, &req);
        }
        bump(&env);
    }

    // ----- read -----

    pub fn state(env: Env) -> VaultState {
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        let agent: Option<Agent> = env.storage().instance().get(&Key::Agent);
        let agent_spent_today = match &agent {
            Some(a) => spent_today(&env, &a.address),
            None => 0,
        };
        VaultState {
            sender: get(&env, &Key::Sender),
            spent_today: spent_today(&env, &beneficiary),
            beneficiary,
            token: get(&env, &Key::Token),
            allowance: get(&env, &Key::Allowance),
            daily_limit: get(&env, &Key::DailyLimit),
            emergency: get(&env, &Key::Emergency),
            guardians: get(&env, &Key::Guardians),
            threshold: get(&env, &Key::Threshold),
            pots: get(&env, &Key::Pots),
            agent: match agent {
                Some(a) => Vec::from_array(&env, [a]),
                None => Vec::new(&env),
            },
            agent_spent_today,
            request: match env.storage().instance().get::<Key, EmergencyRequest>(&Key::Request) {
                Some(r) => Vec::from_array(&env, [r]),
                None => Vec::new(&env),
            },
        }
    }
}

#[cfg(test)]
mod test;

#![no_std]
// The constructor takes the whole family setup in one call (8 arguments).
#![allow(clippy::too_many_arguments)]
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
//! * **Grow while it waits (opt-in)** — the beneficiary may choose to lend a
//!   pot's money to a Blend pool until a week before it is due. Interest goes
//!   to the allowance. Off by default: lending carries risk and the yield is
//!   variable, so the app warns before she turns it on.
//!
//! * **Changing a locked recipient** — needs two people (the proposer plus one
//!   other family member) and a 48-hour wait in which anyone in the family
//!   can cancel. A fake "the school changed its account" message can't
//!   redirect the fees.
//! * **A record of every payment out** — the last 30 payments, with where they
//!   went and what they were for, readable by the sender at any time.
//!
//! Any Stellar address works as beneficiary, guardian or agent, including
//! passkey smart accounts (C-addresses), because every check is `require_auth`.

use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    vec, Address, Env, IntoVal, Map, String, Symbol, Vec,
};

/// Client for Blend v2 lending pools, generated from Blend's own pool.wasm (MIT).
#[allow(clippy::too_many_arguments, clippy::zero_prefixed_literal)]
pub mod blend {
    soroban_sdk::contractimport!(file = "blend/pool.wasm");
}

const DAY: u64 = 86_400;
/// How long a recipient change waits before it can take effect.
const CHANGE_DELAY: u64 = 2 * DAY;
/// How many payments the on-chain record keeps.
const RECORD_LEN: u32 = 30;
/// Longest note on a payment, in bytes.
const NOTE_MAX: u32 = 64;
/// Money stops growing at least this long before the pot is due.
const UNLOCK_BEFORE: u64 = 7 * DAY;
/// Blend v2 b_rate is a 12-decimal fixed point number.
const SCALAR_12: i128 = 1_000_000_000_000;
const BLEND_SUPPLY: u32 = 0;
const BLEND_WITHDRAW: u32 = 1;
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
    NoYieldPool = 15,
    TooCloseToDue = 16,
    NothingToGrow = 17,
    NotGrowing = 18,
    NotUnlockableYet = 19,
    ChangePending = 20,
    NoPendingChange = 21,
    ChangeNotReady = 22,
    NotMember = 23,
    RequestChanged = 24,
    NoteTooLong = 25,
}

/// Money locked to a single recipient, optionally growing in Blend until due.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pot {
    pub recipient: Address,
    /// Principal owed to this pot (idle + lent out).
    pub balance: i128,
    /// When the money is needed (unix seconds). 0 = no date, cannot grow.
    pub due: u64,
    /// Principal currently lent to Blend.
    pub supplied: i128,
    /// Blend bTokens held for this pot.
    pub b_tokens: i128,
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

/// A proposed new recipient for a locked pot.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RecipientChange {
    pub new_recipient: Address,
    pub proposed_by: Address,
    /// Empty until a second family member approves, then exactly one.
    pub approved_by: Vec<Address>,
    /// When it may take effect (0 until approved).
    pub ready_at: u64,
}

/// One payment out of the vault, kept on-chain so the sender can see it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Payment {
    pub at: u64,
    /// spend, pot, agent, sos or reclaim
    pub kind: Symbol,
    pub to: Address,
    pub amount: i128,
    /// What it was for, in Mum's words (spend payments).
    pub note: String,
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
    /// Empty when growing is not available, otherwise the Blend pool.
    pub yield_pool: Vec<Address>,
    /// Interest earned so far by each growing pot (value now - principal lent).
    pub growth: Map<Symbol, i128>,
    /// Pending recipient changes, by pot.
    pub changes: Map<Symbol, RecipientChange>,
    /// The last payments out, oldest first.
    pub payments: Vec<Payment>,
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
    YieldPool,
    Changes,
    Payments,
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
    pub note: String,
}

#[contractevent(topics = ["change_proposed"], data_format = "vec")]
pub struct ChangeProposed {
    #[topic]
    pub pot: Symbol,
    pub new_recipient: Address,
    pub by: Address,
}

#[contractevent(topics = ["change_approved"], data_format = "vec")]
pub struct ChangeApproved {
    #[topic]
    pub pot: Symbol,
    pub by: Address,
    pub ready_at: u64,
}

#[contractevent(topics = ["change_cancelled"], data_format = "single-value")]
pub struct ChangeCancelled {
    #[topic]
    pub pot: Symbol,
    pub by: Address,
}

#[contractevent(topics = ["recipient_changed"], data_format = "vec")]
pub struct RecipientChanged {
    #[topic]
    pub pot: Symbol,
    pub old_recipient: Address,
    pub new_recipient: Address,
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

#[contractevent(topics = ["pot_growing"], data_format = "vec")]
pub struct PotGrowing {
    #[topic]
    pub pot: Symbol,
    pub amount: i128,
    pub b_tokens: i128,
}

#[contractevent(topics = ["pot_unlocked"], data_format = "vec")]
pub struct PotUnlocked {
    #[topic]
    pub pot: Symbol,
    pub principal: i128,
    pub returned: i128,
    pub interest: i128,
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

fn yield_pool(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&Key::YieldPool)
        .unwrap_or_else(|| panic_with_error!(env, Error::NoYieldPool))
}

/// (reserve index, b_rate) for the vault token in the Blend pool.
fn reserve_info(env: &Env, pool: &Address) -> (u32, i128) {
    let token: Address = get(env, &Key::Token);
    let r = blend::Client::new(env, pool).get_reserve(&token);
    (r.config.index, r.data.b_rate)
}

fn b_value(b_tokens: i128, b_rate: i128) -> i128 {
    b_tokens * b_rate / SCALAR_12
}

/// Lend `amount` to Blend. Returns the bTokens minted for it.
fn blend_supply(env: &Env, pool: &Address, amount: i128) -> i128 {
    let me = env.current_contract_address();
    let token: Address = get(env, &Key::Token);
    let client = blend::Client::new(env, pool);
    let (index, _) = reserve_info(env, pool);
    let before = client.get_positions(&me).supply.get(index).unwrap_or(0);
    // Blend pulls the tokens from the vault, so the vault authorizes that one transfer.
    env.authorize_as_current_contract(vec![
        env,
        InvokerContractAuthEntry::Contract(SubContractInvocation {
            context: ContractContext {
                contract: token.clone(),
                fn_name: Symbol::new(env, "transfer"),
                args: (me.clone(), pool.clone(), amount).into_val(env),
            },
            sub_invocations: vec![env],
        }),
    ]);
    let req = blend::Request { address: token, amount, request_type: BLEND_SUPPLY };
    let after = client.submit(&me, &me, &me, &vec![env, req]).supply.get(index).unwrap_or(0);
    after - before
}

/// Take a pot's money back out of Blend. Interest goes to the allowance.
fn unwind(env: &Env, name: &Symbol, pot: &mut Pot) {
    if pot.b_tokens <= 0 {
        panic_with_error!(env, Error::NotGrowing);
    }
    let pool = yield_pool(env);
    let me = env.current_contract_address();
    let token: Address = get(env, &Key::Token);
    let tc = token::Client::new(env, &token);
    let (_, b_rate) = reserve_info(env, &pool);
    let value = b_value(pot.b_tokens, b_rate);
    let before = tc.balance(&me);
    let req = blend::Request { address: token.clone(), amount: value, request_type: BLEND_WITHDRAW };
    blend::Client::new(env, &pool).submit(&me, &me, &me, &vec![env, req]);
    let returned = tc.balance(&me) - before;
    let principal = pot.supplied;
    let interest = if returned > principal { returned - principal } else { 0 };
    if returned < principal {
        // A loss in the lending pool reduces what this pot holds. Shown honestly.
        pot.balance -= principal - returned;
    }
    if interest > 0 {
        let a: i128 = get(env, &Key::Allowance);
        set(env, &Key::Allowance, &(a + interest));
    }
    pot.supplied = 0;
    pot.b_tokens = 0;
    PotUnlocked { pot: name.clone(), principal, returned, interest }.publish(env);
}

fn load_pot(env: &Env, pots: &Map<Symbol, Pot>, name: &Symbol) -> Pot {
    pots.get(name.clone()).unwrap_or_else(|| panic_with_error!(env, Error::PotNotFound))
}

fn pay_out(env: &Env, to: &Address, amount: i128) {
    let token: Address = get(env, &Key::Token);
    token::Client::new(env, &token).transfer(&env.current_contract_address(), to, &amount);
}

/// Keep a record of a payment out (the last RECORD_LEN).
fn record(env: &Env, kind: &str, to: &Address, amount: i128, note: String) {
    let mut log: Vec<Payment> = env.storage().instance().get(&Key::Payments).unwrap_or(Vec::new(env));
    log.push_back(Payment { at: env.ledger().timestamp(), kind: Symbol::new(env, kind), to: to.clone(), amount, note });
    while log.len() > RECORD_LEN {
        log.pop_front();
    }
    set(env, &Key::Payments, &log);
}

/// Sender, beneficiary or a guardian.
fn require_member(env: &Env, who: &Address) {
    let sender: Address = get(env, &Key::Sender);
    let beneficiary: Address = get(env, &Key::Beneficiary);
    let guardians: Vec<Address> = get(env, &Key::Guardians);
    if *who != sender && *who != beneficiary && !guardians.contains(who) {
        panic_with_error!(env, Error::NotMember);
    }
}

fn changes(env: &Env) -> Map<Symbol, RecipientChange> {
    env.storage().instance().get(&Key::Changes).unwrap_or(Map::new(env))
}

fn pending_change(env: &Env, all: &Map<Symbol, RecipientChange>, name: &Symbol) -> RecipientChange {
    all.get(name.clone()).unwrap_or_else(|| panic_with_error!(env, Error::NoPendingChange))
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
        yield_pool: Option<Address>,
    ) {
        positive(&env, daily_limit);
        if let Some(p) = yield_pool {
            set(&env, &Key::YieldPool, &p);
        }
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

    /// Create a pot whose money can only ever go to `recipient`, needed by `due`
    /// (unix seconds; 0 for no date).
    pub fn add_pot(env: Env, name: Symbol, recipient: Address, due: u64) {
        let sender: Address = get(&env, &Key::Sender);
        sender.require_auth();
        let mut pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
        if pots.contains_key(name.clone()) {
            panic_with_error!(&env, Error::PotExists);
        }
        pots.set(name, Pot { recipient, balance: 0, due, supplied: 0, b_tokens: 0 });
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
        record(&env, "reclaim", &sender, amount, String::from_str(&env, ""));
        bump(&env);
    }

    // ----- beneficiary: spending -----

    /// Spend from the daily allowance, to anyone, saying what it's for.
    /// Every spend is kept in the on-chain record the sender can read.
    pub fn spend(env: Env, to: Address, amount: i128, note: String) {
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        beneficiary.require_auth();
        positive(&env, amount);
        if note.len() > NOTE_MAX {
            panic_with_error!(&env, Error::NoteTooLong);
        }
        let limit: i128 = get(&env, &Key::DailyLimit);
        let total = charge(&env, &beneficiary, amount, limit, Error::DailyLimitExceeded);
        take_allowance(&env, amount);
        pay_out(&env, &to, amount);
        record(&env, "spend", &to, amount, note.clone());
        Spent { to, amount, spent_today: total, note }.publish(&env);
        bump(&env);
    }

    /// Pay from a locked pot. `to` must be the pot's recipient, or it fails.
    pub fn pay_pot(env: Env, name: Symbol, to: Address, amount: i128) {
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        beneficiary.require_auth();
        positive(&env, amount);
        let mut pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
        let mut pot = load_pot(&env, &pots, &name);
        if to != pot.recipient {
            panic_with_error!(&env, Error::RecipientLocked);
        }
        if pot.b_tokens > 0 {
            unwind(&env, &name, &mut pot);
        }
        if amount > pot.balance {
            panic_with_error!(&env, Error::InsufficientFunds);
        }
        pot.balance -= amount;
        pots.set(name.clone(), pot);
        set(&env, &Key::Pots, &pots);
        pay_out(&env, &to, amount);
        record(&env, "pot", &to, amount, String::from_str(&env, ""));
        PotPaid { pot: name, to, amount }.publish(&env);
        bump(&env);
    }

    // ----- grow while it waits (opt-in, beneficiary only) -----

    /// Mum chooses to lend a pot's idle money to Blend until a week before it
    /// is due. The app shows the risks before she can call this.
    pub fn grow_pot(env: Env, name: Symbol) {
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        beneficiary.require_auth();
        let pool = yield_pool(&env);
        let mut pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
        let mut pot = load_pot(&env, &pots, &name);
        if pot.due == 0 || env.ledger().timestamp() + UNLOCK_BEFORE >= pot.due {
            panic_with_error!(&env, Error::TooCloseToDue);
        }
        let idle = pot.balance - pot.supplied;
        if idle <= 0 {
            panic_with_error!(&env, Error::NothingToGrow);
        }
        let minted = blend_supply(&env, &pool, idle);
        pot.supplied += idle;
        pot.b_tokens += minted;
        pots.set(name.clone(), pot);
        set(&env, &Key::Pots, &pots);
        PotGrowing { pot: name, amount: idle, b_tokens: minted }.publish(&env);
        bump(&env);
    }

    /// Mum changes her mind: take the money back out now.
    pub fn stop_growing(env: Env, name: Symbol) {
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        beneficiary.require_auth();
        let mut pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
        let mut pot = load_pot(&env, &pots, &name);
        unwind(&env, &name, &mut pot);
        pots.set(name, pot);
        set(&env, &Key::Pots, &pots);
        bump(&env);
    }

    /// Anyone (the app, a bot, a relative) can bring the money home once the
    /// due date is a week away, so fees are never stuck in a busy pool.
    pub fn unlock(env: Env, name: Symbol) {
        let mut pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
        let mut pot = load_pot(&env, &pots, &name);
        if env.ledger().timestamp() + UNLOCK_BEFORE < pot.due {
            panic_with_error!(&env, Error::NotUnlockableYet);
        }
        unwind(&env, &name, &mut pot);
        pots.set(name, pot);
        set(&env, &Key::Pots, &pots);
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
        record(&env, "agent", &merchant, amount, String::from_str(&env, ""));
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

    /// A guardian approves the request they were shown: `to` and `amount` must
    /// match the open request, so a request swapped after they looked can't
    /// borrow their approval. When approvals reach the threshold, money moves.
    pub fn approve_emergency(env: Env, guardian: Address, to: Address, amount: i128) {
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
        if req.to != to || req.amount != amount {
            panic_with_error!(&env, Error::RequestChanged);
        }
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
            record(&env, "sos", &req.to, req.amount, String::from_str(&env, ""));
            EmergencyReleased { to: req.to, amount: req.amount }.publish(&env);
        } else {
            set(&env, &Key::Request, &req);
        }
        bump(&env);
    }

    // ----- changing a locked recipient: two people and a 48-hour wait -----

    /// The sender or Mum proposes a new recipient for a pot (e.g. the school
    /// changed its account). Nothing changes until someone else approves and
    /// 48 hours pass.
    pub fn propose_recipient(env: Env, by: Address, name: Symbol, new_recipient: Address) {
        by.require_auth();
        let sender: Address = get(&env, &Key::Sender);
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        if by != sender && by != beneficiary {
            panic_with_error!(&env, Error::NotAuthorized);
        }
        let pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
        load_pot(&env, &pots, &name);
        let mut all = changes(&env);
        if all.contains_key(name.clone()) {
            panic_with_error!(&env, Error::ChangePending);
        }
        all.set(
            name.clone(),
            RecipientChange { new_recipient: new_recipient.clone(), proposed_by: by.clone(), approved_by: Vec::new(&env), ready_at: 0 },
        );
        set(&env, &Key::Changes, &all);
        ChangeProposed { pot: name, new_recipient, by }.publish(&env);
        bump(&env);
    }

    /// A second family member (anyone but the proposer) approves. The 48-hour
    /// wait starts now.
    pub fn approve_recipient(env: Env, by: Address, name: Symbol, new_recipient: Address) {
        by.require_auth();
        require_member(&env, &by);
        let mut all = changes(&env);
        let mut c = pending_change(&env, &all, &name);
        if c.new_recipient != new_recipient {
            panic_with_error!(&env, Error::RequestChanged);
        }
        if c.proposed_by == by || !c.approved_by.is_empty() {
            panic_with_error!(&env, Error::AlreadyApproved);
        }
        c.approved_by.push_back(by.clone());
        c.ready_at = env.ledger().timestamp() + CHANGE_DELAY;
        let ready_at = c.ready_at;
        all.set(name.clone(), c);
        set(&env, &Key::Changes, &all);
        ChangeApproved { pot: name, by, ready_at }.publish(&env);
        bump(&env);
    }

    /// Anyone in the family can stop a change before it takes effect.
    pub fn cancel_recipient(env: Env, by: Address, name: Symbol) {
        by.require_auth();
        require_member(&env, &by);
        let mut all = changes(&env);
        pending_change(&env, &all, &name);
        all.remove(name.clone());
        set(&env, &Key::Changes, &all);
        ChangeCancelled { pot: name, by }.publish(&env);
        bump(&env);
    }

    /// Once approved and 48 hours have passed, anyone can make it take effect.
    pub fn apply_recipient(env: Env, name: Symbol) {
        let mut all = changes(&env);
        let c = pending_change(&env, &all, &name);
        if c.ready_at == 0 || env.ledger().timestamp() < c.ready_at {
            panic_with_error!(&env, Error::ChangeNotReady);
        }
        let mut pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
        let mut pot = load_pot(&env, &pots, &name);
        let old_recipient = pot.recipient.clone();
        pot.recipient = c.new_recipient.clone();
        pots.set(name.clone(), pot);
        set(&env, &Key::Pots, &pots);
        all.remove(name.clone());
        set(&env, &Key::Changes, &all);
        RecipientChanged { pot: name, old_recipient, new_recipient: c.new_recipient }.publish(&env);
        bump(&env);
    }

    // ----- read -----

    pub fn state(env: Env) -> VaultState {
        let beneficiary: Address = get(&env, &Key::Beneficiary);
        let agent: Option<Agent> = env.storage().instance().get(&Key::Agent);
        let pots: Map<Symbol, Pot> = get(&env, &Key::Pots);
        let pool: Option<Address> = env.storage().instance().get(&Key::YieldPool);
        let mut growth = Map::new(&env);
        if let Some(p) = &pool {
            let mut rate: Option<i128> = None;
            for (name, pot) in pots.iter() {
                if pot.b_tokens > 0 {
                    let b_rate = *rate.get_or_insert_with(|| reserve_info(&env, p).1);
                    growth.set(name, b_value(pot.b_tokens, b_rate) - pot.supplied);
                }
            }
        }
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
            pots,
            agent: match agent {
                Some(a) => Vec::from_array(&env, [a]),
                None => Vec::new(&env),
            },
            agent_spent_today,
            request: match env.storage().instance().get::<Key, EmergencyRequest>(&Key::Request) {
                Some(r) => Vec::from_array(&env, [r]),
                None => Vec::new(&env),
            },
            yield_pool: match pool {
                Some(p) => Vec::from_array(&env, [p]),
                None => Vec::new(&env),
            },
            growth,
            changes: changes(&env),
            payments: env.storage().instance().get(&Key::Payments).unwrap_or(Vec::new(&env)),
        }
    }
}

#[cfg(test)]
mod test;
#[cfg(test)]
mod test_yield;

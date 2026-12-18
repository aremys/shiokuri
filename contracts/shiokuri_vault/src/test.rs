#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Env, String,
};

fn note(env: &Env, t: &str) -> String {
    String::from_str(env, t)
}

const USD: i128 = 10_000_000; // 7 decimals, like USDC on Stellar

struct Family {
    env: Env,
    vault: ShiokuriVaultClient<'static>,
    usdc: TokenClient<'static>,
    sender: Address,
    mum: Address,
    school: Address,
    shop: Address,
    data_vendor: Address,
    power_vendor: Address,
    agent: Address,
    uncle: Address,
    auntie: Address,
    brother: Address,
}

fn setup() -> Family {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_766_000_000);

    let issuer = Address::generate(&env);
    let usdc_id = env.register_stellar_asset_contract_v2(issuer).address();
    let usdc = TokenClient::new(&env, &usdc_id);
    let mint = StellarAssetClient::new(&env, &usdc_id);

    let sender = Address::generate(&env);
    let mum = Address::generate(&env);
    let uncle = Address::generate(&env);
    let auntie = Address::generate(&env);
    let brother = Address::generate(&env);
    mint.mint(&sender, &(2_000 * USD));

    let vault_id = env.register(
        ShiokuriVault,
        (
            sender.clone(),
            mum.clone(),
            usdc_id.clone(),
            10 * USD,
            vec![&env, uncle.clone(), auntie.clone(), brother.clone()],
            2u32,
            None::<Address>,
        ),
    );
    let vault = ShiokuriVaultClient::new(&env, &vault_id);

    let school = Address::generate(&env);
    vault.add_pot(&symbol_short!("school"), &school, &(1_766_000_000 + 90 * DAY));
    vault.fund(&sender, &Target::Allowance, &(100 * USD));
    vault.fund(&sender, &Target::Pot(symbol_short!("school")), &(300 * USD));
    vault.fund(&sender, &Target::Emergency, &(200 * USD));

    Family {
        shop: Address::generate(&env),
        data_vendor: Address::generate(&env),
        power_vendor: Address::generate(&env),
        agent: Address::generate(&env),
        env,
        vault,
        usdc,
        sender,
        mum,
        school,
        uncle,
        auntie,
        brother,
    }
}

const ALL_ERRORS: [Error; 25] = [
    Error::InvalidAmount,
    Error::InsufficientFunds,
    Error::DailyLimitExceeded,
    Error::PotNotFound,
    Error::RecipientLocked,
    Error::NoAgent,
    Error::MerchantNotAllowed,
    Error::AgentLimitExceeded,
    Error::NotGuardian,
    Error::AlreadyApproved,
    Error::NoEmergencyRequest,
    Error::BadThreshold,
    Error::NotAuthorized,
    Error::PotExists,
    Error::NoYieldPool,
    Error::TooCloseToDue,
    Error::NothingToGrow,
    Error::NotGrowing,
    Error::NotUnlockableYet,
    Error::ChangePending,
    Error::NoPendingChange,
    Error::ChangeNotReady,
    Error::NotMember,
    Error::RequestChanged,
    Error::NoteTooLong,
];

/// Pull the contract error out of a `try_` call so tests can compare it.
pub(crate) fn err<T, E>(r: Result<T, Result<soroban_sdk::Error, E>>) -> Error {
    match r {
        Err(Ok(e)) => *ALL_ERRORS
            .iter()
            .find(|v| e == soroban_sdk::Error::from_contract_error(**v as u32))
            .unwrap_or_else(|| panic!("unknown error {:?}", e)),
        _ => panic!("expected contract error"),
    }
}

#[test]
fn funding_lands_in_the_right_places() {
    let f = setup();
    let s = f.vault.state();
    assert_eq!(s.allowance, 100 * USD);
    assert_eq!(s.emergency, 200 * USD);
    assert_eq!(s.pots.get(symbol_short!("school")).unwrap().balance, 300 * USD);
    assert_eq!(f.usdc.balance(&f.vault.address), 600 * USD);
    assert_eq!(f.usdc.balance(&f.sender), 1_400 * USD);
}

#[test]
fn mum_spends_within_daily_limit() {
    let f = setup();
    f.vault.spend(&f.shop, &(6 * USD), &note(&f.env, "food"));
    f.vault.spend(&f.shop, &(4 * USD), &note(&f.env, "food"));
    assert_eq!(f.usdc.balance(&f.shop), 10 * USD);
    let s = f.vault.state();
    assert_eq!(s.spent_today, 10 * USD);
    assert_eq!(s.allowance, 90 * USD);
}

#[test]
fn daily_limit_blocks_overspend_then_resets_tomorrow() {
    let f = setup();
    f.vault.spend(&f.shop, &(8 * USD), &note(&f.env, "food"));
    assert_eq!(
        err(f.vault.try_spend(&f.shop, &(3 * USD), &note(&f.env, "food"))),
        Error::DailyLimitExceeded
    );
    // Next day the allowance opens up again.
    f.env.ledger().with_mut(|l| l.timestamp += DAY);
    f.vault.spend(&f.shop, &(3 * USD), &note(&f.env, "food"));
    assert_eq!(f.vault.state().spent_today, 3 * USD);
}

#[test]
fn school_fees_only_go_to_the_school() {
    let f = setup();
    let school = symbol_short!("school");
    assert_eq!(
        err(f.vault.try_pay_pot(&school, &f.shop, &(50 * USD))),
        Error::RecipientLocked
    );
    f.vault.pay_pot(&school, &f.school, &(300 * USD));
    assert_eq!(f.usdc.balance(&f.school), 300 * USD);
    assert_eq!(f.vault.state().pots.get(school).unwrap().balance, 0);
}

#[test]
fn pot_cannot_overdraw_or_be_unknown() {
    let f = setup();
    assert_eq!(
        err(f.vault.try_pay_pot(&symbol_short!("school"), &f.school, &(301 * USD))),
        Error::InsufficientFunds
    );
    assert_eq!(
        err(f.vault.try_pay_pot(&symbol_short!("rent"), &f.school, &USD)),
        Error::PotNotFound
    );
    assert_eq!(
        err(f.vault.try_add_pot(&symbol_short!("school"), &f.shop, &0)),
        Error::PotExists
    );
}

#[test]
fn agent_pays_bills_on_a_leash() {
    let f = setup();
    let merchants = vec![&f.env, f.data_vendor.clone(), f.power_vendor.clone()];
    f.vault.set_agent(&f.agent, &(5 * USD), &merchants);

    f.vault.agent_pay(&f.data_vendor, &(2 * USD));
    f.vault.agent_pay(&f.power_vendor, &(2 * USD));
    // Third bill would take it past $5 today.
    assert_eq!(
        err(f.vault.try_agent_pay(&f.data_vendor, &(2 * USD))),
        Error::AgentLimitExceeded
    );
    // Never to a merchant outside the list.
    assert_eq!(
        err(f.vault.try_agent_pay(&f.shop, &USD)),
        Error::MerchantNotAllowed
    );
    let s = f.vault.state();
    assert_eq!(s.agent_spent_today, 4 * USD);
    // Agent spending does not eat Mum's own daily limit.
    assert_eq!(s.spent_today, 0);
    assert_eq!(s.allowance, 96 * USD);
}

#[test]
fn mum_can_revoke_the_agent() {
    let f = setup();
    f.vault.set_agent(&f.agent, &(5 * USD), &vec![&f.env, f.data_vendor.clone()]);
    f.vault.revoke_agent(&f.mum);
    assert_eq!(
        err(f.vault.try_agent_pay(&f.data_vendor, &USD)),
        Error::NoAgent
    );
    // A stranger cannot revoke.
    f.vault.set_agent(&f.agent, &(5 * USD), &vec![&f.env, f.data_vendor.clone()]);
    assert_eq!(
        err(f.vault.try_revoke_agent(&f.shop)),
        Error::NotAuthorized
    );
}

#[test]
fn emergency_needs_two_of_three_guardians() {
    let f = setup();
    let hospital = Address::generate(&f.env);
    f.vault.request_emergency(&hospital, &(150 * USD));

    f.vault.approve_emergency(&f.uncle, &hospital, &(150 * USD));
    assert_eq!(f.usdc.balance(&hospital), 0);
    assert_eq!(
        err(f.vault.try_approve_emergency(&f.uncle, &hospital, &(150 * USD))),
        Error::AlreadyApproved
    );
    assert_eq!(
        err(f.vault.try_approve_emergency(&f.shop, &hospital, &(150 * USD))),
        Error::NotGuardian
    );

    f.vault.approve_emergency(&f.auntie, &hospital, &(150 * USD));
    assert_eq!(f.usdc.balance(&hospital), 150 * USD);
    let s = f.vault.state();
    assert_eq!(s.emergency, 50 * USD);
    assert!(s.request.is_empty());
    // Request is consumed; a late approval finds nothing.
    assert_eq!(
        err(f.vault.try_approve_emergency(&f.brother, &hospital, &(150 * USD))),
        Error::NoEmergencyRequest
    );
}

#[test]
fn sender_can_reclaim_but_not_beyond_allowance() {
    let f = setup();
    f.vault.reclaim(&(40 * USD));
    assert_eq!(f.usdc.balance(&f.sender), 1_440 * USD);
    assert_eq!(
        err(f.vault.try_reclaim(&(61 * USD))),
        Error::InsufficientFunds
    );
}

#[test]
fn rejects_zero_and_negative_amounts() {
    let f = setup();
    assert_eq!(err(f.vault.try_spend(&f.shop, &0, &note(&f.env, "food"))), Error::InvalidAmount);
    // Growing is unavailable when the vault has no yield pool.
    assert_eq!(err(f.vault.try_grow_pot(&symbol_short!("school"))), Error::NoYieldPool);
    assert_eq!(
        err(f.vault.try_fund(&f.sender, &Target::Allowance, &-5)),
        Error::InvalidAmount
    );
}

#[test]
fn spend_requires_mums_signature() {
    let f = setup();
    f.vault.spend(&f.shop, &USD, &note(&f.env, "food"));
    let auths = f.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, f.mum);
}

#[test]
fn bad_threshold_is_rejected_at_creation() {
    let env = Env::default();
    let a = Address::generate(&env);
    let token = Address::generate(&env);
    let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.register(
            ShiokuriVault,
            (a.clone(), a.clone(), token, 10 * USD, vec![&env, a.clone()], 2u32, None::<Address>),
        )
    }));
    assert!(res.is_err());
}

// ---------- changing the school's account ----------

#[test]
fn school_account_changes_only_with_two_people_and_a_wait() {
    let f = setup();
    let pot = symbol_short!("school");
    let new_school = Address::generate(&f.env);

    // Proposing changes nothing yet.
    f.vault.propose_recipient(&f.sender, &pot, &new_school);
    assert_eq!(f.vault.state().pots.get(pot.clone()).unwrap().recipient, f.school);
    // The proposer can't approve their own change.
    assert_eq!(err(f.vault.try_approve_recipient(&f.sender, &pot, &new_school)), Error::AlreadyApproved);
    // Not ready until a second person approves.
    assert_eq!(err(f.vault.try_apply_recipient(&pot)), Error::ChangeNotReady);

    f.vault.approve_recipient(&f.mum, &pot, &new_school);
    // Still the old school during the 48-hour wait.
    f.env.ledger().with_mut(|l| l.timestamp += 47 * 3600);
    assert_eq!(err(f.vault.try_apply_recipient(&pot)), Error::ChangeNotReady);
    assert_eq!(err(f.vault.try_pay_pot(&pot, &new_school, &(10 * USD))), Error::RecipientLocked);

    f.env.ledger().with_mut(|l| l.timestamp += 3600);
    f.vault.apply_recipient(&pot);
    // The fees now only go to the new account, and never to the old one.
    f.vault.pay_pot(&pot, &new_school, &(10 * USD));
    assert_eq!(f.usdc.balance(&new_school), 10 * USD);
    assert_eq!(err(f.vault.try_pay_pot(&pot, &f.school, &USD)), Error::RecipientLocked);
    assert!(f.vault.state().changes.is_empty());
}

#[test]
fn anyone_in_the_family_can_cancel_a_change() {
    let f = setup();
    let pot = symbol_short!("school");
    let fake = Address::generate(&f.env);
    f.vault.propose_recipient(&f.mum, &pot, &fake);
    f.vault.approve_recipient(&f.uncle, &pot, &fake);
    // The sender phones the school, finds out it's fake, and cancels.
    f.vault.cancel_recipient(&f.sender, &pot);
    f.env.ledger().with_mut(|l| l.timestamp += 3 * DAY);
    assert_eq!(err(f.vault.try_apply_recipient(&pot)), Error::NoPendingChange);
    assert_eq!(f.vault.state().pots.get(pot).unwrap().recipient, f.school);
}

#[test]
fn recipient_changes_have_guard_rails() {
    let f = setup();
    let pot = symbol_short!("school");
    let a = Address::generate(&f.env);
    let b = Address::generate(&f.env);
    // Guardians and outsiders can't propose.
    assert_eq!(err(f.vault.try_propose_recipient(&f.uncle, &pot, &a)), Error::NotAuthorized);
    assert_eq!(err(f.vault.try_propose_recipient(&f.shop, &pot, &a)), Error::NotAuthorized);
    assert_eq!(err(f.vault.try_propose_recipient(&f.sender, &symbol_short!("rent"), &a)), Error::PotNotFound);
    f.vault.propose_recipient(&f.sender, &pot, &a);
    // One change at a time.
    assert_eq!(err(f.vault.try_propose_recipient(&f.mum, &pot, &b)), Error::ChangePending);
    // Outsiders can't approve or cancel.
    assert_eq!(err(f.vault.try_approve_recipient(&f.shop, &pot, &a)), Error::NotMember);
    assert_eq!(err(f.vault.try_cancel_recipient(&f.shop, &pot)), Error::NotMember);
    // An approval is for the account the approver was shown.
    assert_eq!(err(f.vault.try_approve_recipient(&f.mum, &pot, &b)), Error::RequestChanged);
    f.vault.approve_recipient(&f.mum, &pot, &a);
    assert_eq!(err(f.vault.try_approve_recipient(&f.uncle, &pot, &a)), Error::AlreadyApproved);
}

// ---------- the record the sender can read ----------

#[test]
fn every_payment_out_is_on_the_record() {
    let f = setup();
    let hospital = Address::generate(&f.env);
    f.vault.spend(&f.shop, &(3 * USD), &note(&f.env, "rice and pepper"));
    f.vault.pay_pot(&symbol_short!("school"), &f.school, &(50 * USD));
    f.vault.set_agent(&f.agent, &(5 * USD), &vec![&f.env, f.data_vendor.clone()]);
    f.vault.agent_pay(&f.data_vendor, &(2 * USD));
    f.vault.request_emergency(&hospital, &(20 * USD));
    f.vault.approve_emergency(&f.uncle, &hospital, &(20 * USD));
    f.vault.approve_emergency(&f.brother, &hospital, &(20 * USD));
    f.vault.reclaim(&USD);

    let log = f.vault.state().payments;
    let kinds: std::vec::Vec<_> = log.iter().map(|p| p.kind).collect();
    assert_eq!(
        kinds,
        ["spend", "pot", "agent", "sos", "reclaim"].map(|k| Symbol::new(&f.env, k)).to_vec()
    );
    let first = log.get(0).unwrap();
    assert_eq!((first.to, first.amount, first.note), (f.shop.clone(), 3 * USD, note(&f.env, "rice and pepper")));
    assert_eq!(log.get(1).unwrap().to, f.school);
}

#[test]
fn the_record_keeps_the_last_thirty() {
    let f = setup();
    for _ in 0..35 {
        f.vault.spend(&f.shop, &(USD / 10), &note(&f.env, "bread"));
    }
    assert_eq!(f.vault.state().payments.len(), 30);
}

#[test]
fn notes_are_short() {
    let f = setup();
    let long = note(&f.env, "a note that goes on and on about what the money was for, far past the limit");
    assert_eq!(err(f.vault.try_spend(&f.shop, &USD, &long)), Error::NoteTooLong);
}

// ---------- emergency approvals are tied to what the guardian saw ----------

#[test]
fn a_swapped_emergency_request_cannot_use_old_approvals() {
    let f = setup();
    let hospital = Address::generate(&f.env);
    let someone_else = Address::generate(&f.env);
    f.vault.request_emergency(&hospital, &(100 * USD));
    f.vault.approve_emergency(&f.uncle, &hospital, &(100 * USD));
    // The request is replaced with a different one.
    f.vault.request_emergency(&someone_else, &(190 * USD));
    // Auntie approved the hospital request on her phone; it lands now and is refused.
    assert_eq!(
        err(f.vault.try_approve_emergency(&f.auntie, &hospital, &(100 * USD))),
        Error::RequestChanged
    );
    // And the uncle's earlier approval didn't carry over.
    assert!(f.vault.state().request.get(0).unwrap().approvals.is_empty());
    assert_eq!(f.usdc.balance(&someone_else), 0);
}

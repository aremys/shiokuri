#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Env,
};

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

const ALL_ERRORS: [Error; 19] = [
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
    f.vault.spend(&f.shop, &(6 * USD));
    f.vault.spend(&f.shop, &(4 * USD));
    assert_eq!(f.usdc.balance(&f.shop), 10 * USD);
    let s = f.vault.state();
    assert_eq!(s.spent_today, 10 * USD);
    assert_eq!(s.allowance, 90 * USD);
}

#[test]
fn daily_limit_blocks_overspend_then_resets_tomorrow() {
    let f = setup();
    f.vault.spend(&f.shop, &(8 * USD));
    assert_eq!(
        err(f.vault.try_spend(&f.shop, &(3 * USD))),
        Error::DailyLimitExceeded
    );
    // Next day the allowance opens up again.
    f.env.ledger().with_mut(|l| l.timestamp += DAY);
    f.vault.spend(&f.shop, &(3 * USD));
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

    f.vault.approve_emergency(&f.uncle);
    assert_eq!(f.usdc.balance(&hospital), 0);
    assert_eq!(
        err(f.vault.try_approve_emergency(&f.uncle)),
        Error::AlreadyApproved
    );
    assert_eq!(
        err(f.vault.try_approve_emergency(&f.shop)),
        Error::NotGuardian
    );

    f.vault.approve_emergency(&f.auntie);
    assert_eq!(f.usdc.balance(&hospital), 150 * USD);
    let s = f.vault.state();
    assert_eq!(s.emergency, 50 * USD);
    assert!(s.request.is_empty());
    // Request is consumed; a late approval finds nothing.
    assert_eq!(
        err(f.vault.try_approve_emergency(&f.brother)),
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
    assert_eq!(err(f.vault.try_spend(&f.shop, &0)), Error::InvalidAmount);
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
    f.vault.spend(&f.shop, &USD);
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

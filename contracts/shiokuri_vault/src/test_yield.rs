//! Opt-in yield, tested against a real Blend v2 pool (Blend's own compiled
//! contracts, MIT) running in the test environment, with a borrower paying
//! interest so the vault actually earns.
#![cfg(test)]
// Blend configs are written in its 7-decimal fixed point style (0_7500000 = 0.75).
#![allow(clippy::zero_prefixed_literal, clippy::inconsistent_digit_grouping, clippy::too_many_arguments)]
extern crate std;

use super::*;
use crate::test::err;
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, BytesN as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, BytesN, Env, String,
};

mod backstop {
    soroban_sdk::contractimport!(file = "blend/backstop.wasm");
}
mod emitter {
    soroban_sdk::contractimport!(file = "blend/emitter.wasm");
}
mod pool_factory {
    soroban_sdk::contractimport!(file = "blend/pool_factory.wasm");
}
mod comet {
    soroban_sdk::contractimport!(file = "blend/comet.wasm");
}

const USD: i128 = 10_000_000;
const NOW: u64 = 1_766_000_000;

/// SEP-40 style price feed: every asset is worth $1.
#[contract]
pub struct MockOracle;
#[contractimpl]
impl MockOracle {
    pub fn decimals(_env: Env) -> u32 {
        7
    }
    pub fn lastprice(env: Env, _asset: blend::Asset) -> Option<blend::PriceData> {
        Some(blend::PriceData { price: 1_0000000, timestamp: env.ledger().timestamp() })
    }
}

fn reserve_config(index: u32) -> blend::ReserveConfig {
    blend::ReserveConfig {
        decimals: 7,
        c_factor: 0_7500000,
        l_factor: 0_7500000,
        util: 0_7500000,
        max_util: 0_9500000,
        r_base: 0_0100000,
        r_one: 0_0500000,
        r_two: 0_5000000,
        r_three: 1_5000000,
        reactivity: 0_0000020,
        index,
        supply_cap: 100_000_000 * USD,
        enabled: true,
    }
}

struct World {
    env: Env,
    vault: ShiokuriVaultClient<'static>,
    usdc: TokenClient<'static>,
    pool: blend::Client<'static>,
    sender: Address,
    school: Address,
    borrower: Address,
    coll: Address,
}

/// Deploy Blend (same steps as Blend's own BlendFixture), one pool with
/// USDC + a collateral token, and a Shiokuri vault that may lend to it.
fn world() -> World {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);
    env.cost_estimate().budget().reset_unlimited();

    let admin = Address::generate(&env);
    let blnd = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let usdc_id = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let coll = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let blnd_m = StellarAssetClient::new(&env, &blnd);
    let usdc_m = StellarAssetClient::new(&env, &usdc_id);
    blnd_m.mint(&admin, &(1_000 * USD * 2001));
    usdc_m.mint(&admin, &(25 * USD * 2001));

    // backstop token (comet BLND:USDC 80:20)
    let comet_id = env.register(comet::WASM, ());
    let comet_c = comet::Client::new(&env, &comet_id);
    comet_c.init(&admin, &vec![&env, blnd.clone(), usdc_id.clone()], &vec![&env, 0_8000000, 0_2000000], &vec![&env, 1_000 * USD, 25 * USD], &0_0030000);
    comet_c.join_pool(&(199_900 * USD), &vec![&env, 1_000 * USD * 2000, 25 * USD * 2000], &admin);

    let emitter_id = env.register(emitter::WASM, ());
    let backstop_id = Address::generate(&env);
    let factory_id = Address::generate(&env);
    blnd_m.set_admin(&emitter_id);
    emitter::Client::new(&env, &emitter_id).initialize(&blnd, &backstop_id, &comet_id);
    env.register_at(&backstop_id, backstop::WASM, (comet_id.clone(), emitter_id, blnd.clone(), usdc_id.clone(), factory_id.clone(), Vec::<(Address, i128)>::new(&env)));
    let pool_hash = env.deployer().upload_contract_wasm(blend::WASM);
    env.register_at(&factory_id, pool_factory::WASM, (pool_factory::PoolInitMeta { backstop: backstop_id.clone(), blnd_id: blnd.clone(), pool_hash },));

    let oracle = env.register(MockOracle, ());
    let pool_id = pool_factory::Client::new(&env, &factory_id).deploy(&admin, &String::from_str(&env, "Shiokuri test"), &BytesN::<32>::random(&env), &oracle, &0_1000000, &4, &1_0000000);
    let pool = blend::Client::new(&env, &pool_id);
    pool.queue_set_reserve(&usdc_id, &reserve_config(0));
    pool.set_reserve(&usdc_id);
    pool.queue_set_reserve(&coll, &reserve_config(1));
    pool.set_reserve(&coll);
    backstop::Client::new(&env, &backstop_id).deposit(&admin, &pool_id, &(50_000 * USD));
    pool.set_status(&3);
    pool.update_status();

    // the family vault, with the pool available for opt-in growing
    let sender = Address::generate(&env);
    let mum = Address::generate(&env);
    let school = Address::generate(&env);
    usdc_m.mint(&sender, &(1_000 * USD));
    let g = vec![&env, Address::generate(&env), Address::generate(&env), Address::generate(&env)];
    let vault_id = env.register(ShiokuriVault, (sender.clone(), mum, usdc_id.clone(), 10 * USD, g, 2u32, Some(pool_id.clone())));
    let vault = ShiokuriVaultClient::new(&env, &vault_id);
    vault.add_pot(&symbol_short!("school"), &school, &(NOW + 90 * DAY));
    vault.fund(&sender, &Target::Pot(symbol_short!("school")), &(300 * USD));
    vault.fund(&sender, &Target::Allowance, &(100 * USD));

    // another lender adds liquidity, so withdrawals stay possible
    let lender = Address::generate(&env);
    usdc_m.mint(&lender, &(2_000 * USD));
    pool.submit(&lender, &lender, &lender, &vec![&env, blend::Request { address: usdc_id.clone(), amount: 2_000 * USD, request_type: BLEND_SUPPLY }]);

    let borrower = Address::generate(&env);
    env.cost_estimate().budget().reset_unlimited();
    World { usdc: TokenClient::new(&env, &usdc_id), env, vault, pool, sender, school, borrower, coll }
}

/// Someone borrows USDC against collateral, so lenders earn interest.
fn borrow(w: &World, amount: i128) {
    StellarAssetClient::new(&w.env, &w.coll).mint(&w.borrower, &(10_000 * USD));
    w.pool.submit(
        &w.borrower,
        &w.borrower,
        &w.borrower,
        &vec![
            &w.env,
            blend::Request { address: w.coll.clone(), amount: 10_000 * USD, request_type: 2 }, // supply collateral
            blend::Request { address: w.usdc.address.clone(), amount, request_type: 4 },       // borrow
        ],
    );
}

#[test]
fn mum_can_grow_the_school_pot_and_interest_goes_to_her_allowance() {
    let w = world();
    let school = symbol_short!("school");
    w.vault.grow_pot(&school);

    let s = w.vault.state();
    let pot = s.pots.get(school.clone()).unwrap();
    assert_eq!(pot.supplied, 300 * USD);
    assert!(pot.b_tokens > 0);
    assert_eq!(s.yield_pool.len(), 1);
    // the money left the vault for the pool
    assert_eq!(w.usdc.balance(&w.vault.address), 100 * USD);

    borrow(&w, 1_500 * USD);
    w.env.ledger().with_mut(|l| l.timestamp += 60 * DAY);
    let grown = w.vault.state().growth.get(school.clone()).unwrap();
    assert!(grown > 0, "interest should accrue while borrowed, got {grown}");

    // 7 days before the due date anyone can bring it home
    w.env.ledger().with_mut(|l| l.timestamp = NOW + 84 * DAY);
    w.vault.unlock(&school);
    let s = w.vault.state();
    let pot = s.pots.get(school.clone()).unwrap();
    assert_eq!(pot.b_tokens, 0);
    assert_eq!(pot.supplied, 0);
    assert_eq!(pot.balance, 300 * USD, "principal is back in the pot");
    let interest = s.allowance - 100 * USD;
    assert!(interest > 0, "interest went to the allowance");
    std::println!("90-day school pot earned {} USDC (7dp units: {})", interest as f64 / 1e7, interest);

    // and fees still only reach the school
    w.vault.pay_pot(&school, &w.school, &(300 * USD));
    assert_eq!(w.usdc.balance(&w.school), 300 * USD);
}

#[test]
fn mum_can_stop_growing_any_time() {
    let w = world();
    let school = symbol_short!("school");
    w.vault.grow_pot(&school);
    w.env.ledger().with_mut(|l| l.timestamp += 3 * DAY);
    w.vault.stop_growing(&school);
    let pot = w.vault.state().pots.get(school.clone()).unwrap();
    assert_eq!(pot.b_tokens, 0);
    assert!(pot.balance >= 300 * USD - 1, "nothing lost when nobody borrowed");
    assert_eq!(err(w.vault.try_stop_growing(&school)), Error::NotGrowing);
}

#[test]
fn paying_the_school_brings_growing_money_home_first() {
    let w = world();
    let school = symbol_short!("school");
    w.vault.grow_pot(&school);
    borrow(&w, 1_000 * USD);
    w.env.ledger().with_mut(|l| l.timestamp += 30 * DAY);
    w.vault.pay_pot(&school, &w.school, &(300 * USD));
    assert_eq!(w.usdc.balance(&w.school), 300 * USD);
    let s = w.vault.state();
    assert_eq!(s.pots.get(school).unwrap().b_tokens, 0);
    assert!(s.allowance > 100 * USD);
}

#[test]
fn growing_has_guard_rails() {
    let w = world();
    let school = symbol_short!("school");
    // cannot unlock early: the money is meant to be growing
    w.vault.grow_pot(&school);
    assert_eq!(err(w.vault.try_unlock(&school)), Error::NotUnlockableYet);
    // nothing idle left to grow
    assert_eq!(err(w.vault.try_grow_pot(&school)), Error::NothingToGrow);
    w.vault.stop_growing(&school);
    // too close to the due date: never start growing inside the last week
    w.env.ledger().with_mut(|l| l.timestamp = NOW + 85 * DAY);
    assert_eq!(err(w.vault.try_grow_pot(&school)), Error::TooCloseToDue);
    // a pot with no due date cannot grow
    w.vault.add_pot(&symbol_short!("rent"), &w.school, &0);
    w.vault.fund(&w.sender, &Target::Pot(symbol_short!("rent")), &(50 * USD));
    assert_eq!(err(w.vault.try_grow_pot(&symbol_short!("rent"))), Error::TooCloseToDue);
}

#[test]
fn only_mum_can_choose_to_grow() {
    let w = world();
    w.vault.grow_pot(&symbol_short!("school"));
    let auths = w.env.auths();
    assert_eq!(auths[0].0, w.vault.state().beneficiary);
}

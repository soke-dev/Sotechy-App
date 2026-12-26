extern crate std;

use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{vec, Address, BytesN, Env, String};

struct Setup {
    env: Env,
    c: SotechyClient<'static>,
    owner: Address,
    api: Address,
}

/// A contract with $SOTECHY (1) and a store's token (2)
fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| l.timestamp = 1_000 * DAY_SECS);
    let owner = Address::generate(&env);
    let api = Address::generate(&env);
    let id = env.register(Sotechy, (owner.clone(), api.clone(), 1_000_000i128, 2_000_000i128));
    let c = SotechyClient::new(&env, &id);
    c.register_token(&api, &s(&env, "1"), &s(&env, "SOTECHY"));
    c.register_token(&api, &s(&env, "2"), &s(&env, "YOURSTORE"));
    Setup { env, c, owner, api }
}

fn s(env: &Env, v: &str) -> String {
    String::from_str(env, v)
}

fn op(env: &Env, kind: OpKind, token: &str, from: Option<&str>, to: Option<&str>, amount: i128, seq: u64) -> Op {
    Op { kind, token_id: s(env, token), from: from.map(|f| s(env, f)), to: to.map(|t| s(env, t)), amount, memo: s(env, "SO-1024"), seq }
}

fn fp(env: &Env, b: u8) -> BytesN<32> {
    BytesN::from_array(env, &[b; 32])
}

const ADA: &str = "0x00000000000000000000000000000000000000ad";

#[test]
fn mints_moves_and_burns() {
    let t = setup();
    let e = &t.env;
    t.c.apply_ops(&t.api, &vec![e, op(e, OpKind::Mint, "2", None, Some(ADA), 572_000, 1)]);
    assert_eq!(t.c.balance(&s(e, ADA), &s(e, "2")), 572_000);
    assert_eq!(t.c.supply(&s(e, "2")), 572_000);
    t.c.apply_ops(&t.api, &vec![e, op(e, OpKind::Move, "2", Some(ADA), Some("pool"), 10_000, 2), op(e, OpKind::Burn, "2", Some(ADA), None, 2_000, 3)]);
    assert_eq!(t.c.balance(&s(e, ADA), &s(e, "2")), 560_000);
    assert_eq!(t.c.balance(&s(e, "pool"), &s(e, "2")), 10_000);
    assert_eq!(t.c.supply(&s(e, "2")), 570_000);
    assert_eq!(t.c.last_seq(), 3);
}

#[test]
fn a_resent_batch_doesnt_mint_twice() {
    let t = setup();
    let e = &t.env;
    let batch = vec![e, op(e, OpKind::Mint, "2", None, Some(ADA), 25_000, 7)];
    t.c.apply_ops(&t.api, &batch);
    t.c.apply_ops(&t.api, &batch);
    assert_eq!(t.c.balance(&s(e, ADA), &s(e, "2")), 25_000);
}

#[test]
fn caps_each_mint_and_each_day() {
    let t = setup();
    let e = &t.env;
    assert_eq!(t.c.try_apply_ops(&t.api, &vec![e, op(e, OpKind::Mint, "1", None, Some(ADA), 1_000_001, 1)]), Err(Ok(Error::OverMintLimit.into())));
    t.c.apply_ops(&t.api, &vec![e, op(e, OpKind::Mint, "1", None, Some(ADA), 1_000_000, 1), op(e, OpKind::Mint, "1", None, Some("bo"), 1_000_000, 2)]);
    assert_eq!(t.c.try_apply_ops(&t.api, &vec![e, op(e, OpKind::Mint, "1", None, Some("cy"), 1, 3)]), Err(Ok(Error::OverDailyLimit.into())));
    // A new day starts the count again
    e.ledger().with_mut(|l| l.timestamp += DAY_SECS);
    t.c.apply_ops(&t.api, &vec![e, op(e, OpKind::Mint, "1", None, Some("cy"), 1, 3)]);
    assert_eq!(t.c.balance(&s(e, "cy"), &s(e, "1")), 1);
}

#[test]
fn cant_spend_more_than_held_or_use_an_unknown_token() {
    let t = setup();
    let e = &t.env;
    t.c.apply_ops(&t.api, &vec![e, op(e, OpKind::Mint, "2", None, Some(ADA), 5, 1)]);
    assert_eq!(t.c.try_apply_ops(&t.api, &vec![e, op(e, OpKind::Burn, "2", Some(ADA), None, 6, 2)]), Err(Ok(Error::NotEnough.into())));
    assert_eq!(t.c.try_apply_ops(&t.api, &vec![e, op(e, OpKind::Mint, "9", None, Some(ADA), 5, 2)]), Err(Ok(Error::UnknownToken.into())));
}

#[test]
fn only_an_operator_writes_and_the_owner_can_pause() {
    let t = setup();
    let e = &t.env;
    let stranger = Address::generate(e);
    assert_eq!(t.c.try_apply_ops(&stranger, &vec![e, op(e, OpKind::Mint, "1", None, Some(ADA), 5, 1)]), Err(Ok(Error::NotOperator.into())));
    t.c.set_paused(&true);
    assert_eq!(t.c.try_apply_ops(&t.api, &vec![e, op(e, OpKind::Mint, "1", None, Some(ADA), 5, 1)]), Err(Ok(Error::Paused.into())));
    t.c.set_paused(&false);
    t.c.set_operator(&t.api, &false);
    assert!(!t.c.is_operator(&t.api));
    assert_eq!(t.c.owner(), t.owner);
}

#[test]
fn receipts_move_with_the_order() {
    let t = setup();
    let e = &t.env;
    let issue = Issue { token_id: s(e, "41"), owner: s(e, ADA), store_id: s(e, "2"), store_name: s(e, "Sotechy Shop"), order: s(e, "SO-1024"), fingerprint: fp(e, 9) };
    t.c.issue(&t.api, &vec![e, issue.clone()]);
    assert_eq!(t.c.receipt_of_order(&s(e, "SO-1024")), Some(s(e, "41")));
    assert!(t.c.verify(&s(e, "41"), &fp(e, 9)));
    assert!(!t.c.verify(&s(e, "41"), &fp(e, 8)));
    t.c.set_status(&t.api, &s(e, "41"), &Status::Shipped, &None);
    t.c.set_status(&t.api, &s(e, "41"), &Status::Delivered, &Some(fp(e, 7)));
    let r = t.c.receipt(&s(e, "41")).unwrap();
    assert_eq!(r.status, Status::Delivered);
    assert!(t.c.verify(&s(e, "41"), &fp(e, 7)));
    // Forward only, and one receipt per order
    assert_eq!(t.c.try_set_status(&t.api, &s(e, "41"), &Status::Shipped, &None), Err(Ok(Error::BadStatus.into())));
    let again = Issue { token_id: s(e, "42"), ..issue };
    assert_eq!(t.c.try_issue(&t.api, &vec![e, again]), Err(Ok(Error::OrderHasReceipt.into())));
    assert_eq!(t.c.receipt_count(), 1);
}

#[test]
fn a_passkey_wallet_claims_what_the_old_id_held() {
    let t = setup();
    let e = &t.env;
    let wallet = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    t.c.apply_ops(&t.api, &vec![e, op(e, OpKind::Mint, "1", None, Some(ADA), 300, 1), op(e, OpKind::Mint, "2", None, Some(ADA), 50, 2)]);
    t.c.issue(&t.api, &vec![e, Issue { token_id: s(e, "41"), owner: s(e, ADA), store_id: s(e, "2"), store_name: s(e, "Sotechy Shop"), order: s(e, "SO-1024"), fingerprint: fp(e, 9) }]);
    t.c.claim(&t.api, &s(e, ADA), &s(e, wallet), &vec![e, s(e, "1"), s(e, "2")], &vec![e, s(e, "41")]);
    assert_eq!(t.c.balances(&s(e, wallet), &vec![e, s(e, "1"), s(e, "2")]), vec![e, 300i128, 50i128]);
    assert_eq!(t.c.balance(&s(e, ADA), &s(e, "1")), 0);
    assert_eq!(t.c.receipt(&s(e, "41")).unwrap().owner, s(e, wallet));
    // A receipt that isn't the old id's can't be taken
    assert_eq!(t.c.try_claim(&t.api, &s(e, "0xother"), &s(e, wallet), &vec![e], &vec![e, s(e, "41")]), Err(Ok(Error::WrongOwner.into())));
}

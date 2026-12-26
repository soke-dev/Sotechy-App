extern crate std;

use super::*;
use soroban_sdk::testutils::Address as _;
use soroban_sdk::{Address, BytesN, Env, String};

fn setup() -> (Env, SotechyReceiptsClient<'static>, Address) {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let id = env.register(SotechyReceipts, (admin.clone(), String::from_str(&env, "https://api.sotechy.shop/stellar/receipts/")));
    (env.clone(), SotechyReceiptsClient::new(&env, &id), admin)
}

fn s(env: &Env, v: &str) -> String {
    String::from_str(env, v)
}

fn fp(env: &Env, b: u8) -> BytesN<32> {
    BytesN::from_array(env, &[b; 32])
}

#[test]
fn mints_and_moves_a_receipt_on() {
    let (env, c, admin) = setup();
    let shopper = Address::generate(&env);
    let id = c.mint(&shopper, &s(&env, "SOT-1001"), &s(&env, "Sotechy"), &fp(&env, 1), &PAID);
    assert_eq!(id, 1);
    assert_eq!(c.owner_of(&1), shopper);
    assert_eq!(c.balance(&shopper), 1);
    assert_eq!(c.total_supply(), 1);
    assert_eq!(c.receipt_of_order(&s(&env, "SOT-1001")), Some(1));
    assert_eq!(c.token_uri(&1), s(&env, "https://api.sotechy.shop/stellar/receipts/1"));
    c.set_status(&s(&env, "SOT-1001"), &SHIPPED, &None);
    c.set_status(&s(&env, "SOT-1001"), &DELIVERED, &Some(fp(&env, 2)));
    let r = c.receipt(&1).unwrap();
    assert_eq!(r.status, DELIVERED);
    assert!(c.verify(&1, &fp(&env, 2)));
    assert!(!c.verify(&1, &fp(&env, 1)));
    assert_eq!(c.admin(), admin);
}

#[test]
fn one_receipt_per_order() {
    let (env, c, _) = setup();
    let shopper = Address::generate(&env);
    c.mint(&shopper, &s(&env, "SOT-1"), &s(&env, "A"), &fp(&env, 1), &PAID);
    assert_eq!(c.try_mint(&shopper, &s(&env, "SOT-1"), &s(&env, "A"), &fp(&env, 1), &PAID), Err(Ok(Error::OrderHasReceipt.into())));
    c.mint(&shopper, &s(&env, "SOT-2"), &s(&env, "A"), &fp(&env, 1), &DELIVERED);
    assert_eq!(c.balance(&shopper), 2);
}

#[test]
fn status_only_moves_forward() {
    let (env, c, _) = setup();
    let shopper = Address::generate(&env);
    let o = s(&env, "SOT-9");
    c.mint(&shopper, &o, &s(&env, "A"), &fp(&env, 1), &SHIPPED);
    assert_eq!(c.try_set_status(&o, &PAID, &None), Err(Ok(Error::BadStatus.into())));
    c.set_status(&o, &REFUNDED, &None);
    assert_eq!(c.try_set_status(&o, &DELIVERED, &None), Err(Ok(Error::BadStatus.into())));
    assert_eq!(c.try_set_status(&s(&env, "nope"), &SHIPPED, &None), Err(Ok(Error::NoReceipt.into())));
}

#[test]
fn big_token_ids_in_the_uri() {
    let (env, c, _) = setup();
    let shopper = Address::generate(&env);
    for i in 0..12u32 {
        c.mint(&shopper, &String::from_str(&env, &std::format!("O{i}")), &s(&env, "A"), &fp(&env, 1), &PAID);
    }
    assert_eq!(c.token_uri(&12), s(&env, "https://api.sotechy.shop/stellar/receipts/12"));
    assert!(c.try_token_uri(&13).is_err());
}

#[test]
#[should_panic]
fn only_the_admin_mints() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let id = env.register(SotechyReceipts, (admin, String::from_str(&env, "x/")));
    let c = SotechyReceiptsClient::new(&env, &id);
    c.mint(&Address::generate(&env), &s(&env, "SOT-1"), &s(&env, "A"), &fp(&env, 1), &PAID);
}

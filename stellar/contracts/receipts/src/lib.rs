#![no_std]
//! Sotechy receipts on Stellar: a soulbound NFT for each order, minted to the shopper's passkey wallet.
//!
//! A receipt holds only the order number, the store, its status (paid → shipped → delivered, or refunded) and a
//! fingerprint (keccak256) of the full receipt: no amounts, no personal details. Whoever has the full receipt can hash
//! it and `verify` it here. Receipts can't be transferred. It follows the read side of SEP-50 (`name`, `symbol`,
//! `token_uri`, `owner_of`, `balance`) so wallets and explorers can show them.
//!
//! Sotechy's operator account is the admin: it mints, moves the status on, and can upgrade the contract.
use soroban_sdk::{contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address, BytesN, Env, String};

pub const PAID: u32 = 0;
pub const SHIPPED: u32 = 1;
pub const DELIVERED: u32 = 2;
pub const REFUNDED: u32 = 3;

/// About 5 seconds a ledger. Entries touched with under 30 days left are kept for another 120.
const LEDGERS_PER_DAY: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * LEDGERS_PER_DAY;
const TTL_EXTEND_TO: u32 = 120 * LEDGERS_PER_DAY;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NoReceipt = 1,
    OrderHasReceipt = 2,
    BadStatus = 3,
    TooLong = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub owner: Address,
    pub order: String,
    pub store: String,
    pub status: u32,
    pub fingerprint: BytesN<32>,
    pub issued_at: u64,
    pub updated_at: u64,
}

#[contracttype]
enum Key {
    Admin,
    BaseUri,
    Count,
    Receipt(u32),
    ByOrder(String),
    Balance(Address),
}

/// SEP-50's mint event: topics ("mint", to), data the token id
#[contractevent]
pub struct Mint {
    #[topic]
    pub to: Address,
    pub token_id: u32,
}

#[contractevent]
pub struct Status {
    #[topic]
    pub token_id: u32,
    pub status: u32,
    pub fingerprint: BytesN<32>,
}

#[contract]
pub struct SotechyReceipts;

#[contractimpl]
impl SotechyReceipts {
    pub fn __constructor(env: Env, admin: Address, base_uri: String) {
        env.storage().instance().set(&Key::Admin, &admin);
        env.storage().instance().set(&Key::BaseUri, &base_uri);
    }

    /// A receipt for a paid order (or one already further along), on the shopper's wallet. Returns its token id.
    pub fn mint(env: Env, to: Address, order: String, store: String, fingerprint: BytesN<32>, status: u32) -> u32 {
        admin(&env);
        if status > REFUNDED {
            panic_with_error!(&env, Error::BadStatus);
        }
        let by_order = Key::ByOrder(order.clone());
        if env.storage().persistent().has(&by_order) {
            panic_with_error!(&env, Error::OrderHasReceipt);
        }
        let id: u32 = env.storage().instance().get(&Key::Count).unwrap_or(0) + 1;
        env.storage().instance().set(&Key::Count, &id);
        let now = env.ledger().timestamp();
        let r = Receipt { owner: to.clone(), order, store, status, fingerprint: fingerprint.clone(), issued_at: now, updated_at: now };
        set(&env, &Key::Receipt(id), &r);
        set(&env, &by_order, &id);
        let bal = Key::Balance(to.clone());
        let n: u32 = env.storage().persistent().get(&bal).unwrap_or(0);
        set(&env, &bal, &(n + 1));
        Mint { to, token_id: id }.publish(&env);
        Status { token_id: id, status, fingerprint }.publish(&env);
        id
    }

    /// Moves an order's receipt on: forward only, and nothing follows delivered or refunded. A new fingerprint
    /// replaces the old one when the full receipt changed (delivery, a refund).
    pub fn set_status(env: Env, order: String, status: u32, fingerprint: Option<BytesN<32>>) {
        admin(&env);
        let id: u32 = env.storage().persistent().get(&Key::ByOrder(order)).unwrap_or_else(|| panic_with_error!(&env, Error::NoReceipt));
        let key = Key::Receipt(id);
        let mut r: Receipt = env.storage().persistent().get(&key).unwrap();
        if r.status >= DELIVERED || status <= r.status || status > REFUNDED {
            panic_with_error!(&env, Error::BadStatus);
        }
        if let Some(f) = fingerprint {
            r.fingerprint = f;
        }
        r.status = status;
        r.updated_at = env.ledger().timestamp();
        set(&env, &key, &r);
        Status { token_id: id, status, fingerprint: r.fingerprint }.publish(&env);
    }

    pub fn set_base_uri(env: Env, base_uri: String) {
        admin(&env);
        env.storage().instance().set(&Key::BaseUri, &base_uri);
    }

    pub fn upgrade(env: Env, wasm_hash: BytesN<32>) {
        admin(&env);
        env.deployer().update_current_contract_wasm(wasm_hash);
    }

    // Views

    pub fn name(env: Env) -> String {
        String::from_str(&env, "Sotechy Receipts")
    }

    pub fn symbol(env: Env) -> String {
        String::from_str(&env, "SOTRCPT")
    }

    /// The base URI followed by the token id, e.g. https://api.sotechy.shop/stellar/receipts/7
    pub fn token_uri(env: Env, token_id: u32) -> String {
        get(&env, token_id);
        let base: String = env.storage().instance().get(&Key::BaseUri).unwrap();
        let mut buf = [0u8; 200];
        let n = base.len() as usize;
        if n > 189 {
            panic_with_error!(&env, Error::TooLong);
        }
        base.copy_into_slice(&mut buf[..n]);
        let mut digits = [0u8; 10];
        let (mut v, mut d) = (token_id, 0);
        loop {
            digits[d] = b'0' + (v % 10) as u8;
            d += 1;
            v /= 10;
            if v == 0 {
                break;
            }
        }
        for i in 0..d {
            buf[n + i] = digits[d - 1 - i];
        }
        String::from_bytes(&env, &buf[..n + d])
    }

    pub fn owner_of(env: Env, token_id: u32) -> Address {
        get(&env, token_id).owner
    }

    pub fn balance(env: Env, owner: Address) -> u32 {
        env.storage().persistent().get(&Key::Balance(owner)).unwrap_or(0)
    }

    pub fn total_supply(env: Env) -> u32 {
        env.storage().instance().get(&Key::Count).unwrap_or(0)
    }

    pub fn receipt(env: Env, token_id: u32) -> Option<Receipt> {
        env.storage().persistent().get(&Key::Receipt(token_id))
    }

    pub fn receipt_of_order(env: Env, order: String) -> Option<u32> {
        env.storage().persistent().get(&Key::ByOrder(order))
    }

    /// True when a full receipt's fingerprint is the one recorded for this token
    pub fn verify(env: Env, token_id: u32, fingerprint: BytesN<32>) -> bool {
        let r: Option<Receipt> = env.storage().persistent().get(&Key::Receipt(token_id));
        r.is_some_and(|r| r.fingerprint == fingerprint)
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&Key::Admin).unwrap()
    }
}

fn admin(env: &Env) {
    let a: Address = env.storage().instance().get(&Key::Admin).unwrap();
    a.require_auth();
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn get(env: &Env, token_id: u32) -> Receipt {
    env.storage().persistent().get(&Key::Receipt(token_id)).unwrap_or_else(|| panic_with_error!(env, Error::NoReceipt))
}

fn set<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key, v: &V) {
    env.storage().persistent().set(key, v);
    env.storage().persistent().extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[cfg(test)]
mod test;

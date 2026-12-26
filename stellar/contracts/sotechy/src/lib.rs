#![no_std]
//! Sotechy on Stellar, in one Soroban contract:
//! - Store tokens: every store's reward token, one token id per store ("1" is $SOTECHY). Customers earn a store's
//!   token on every delivered order and can spend it only at that store, so only the operator (Sotechy's API) mints,
//!   burns or moves tokens, and nobody can trade them.
//! - Receipts: a soulbound receipt for every order, issued when it's paid, whose status moves with the order
//!   (paid → shipped → delivered, or refunded). It holds only the store, the order number, the dates and a fingerprint
//!   (keccak256) of the full receipt: no amounts, no personal details. `verify` checks a full receipt against it.
//!
//! A holder is named by a string: a customer's Sotechy wallet id ("0x…", lowercase) until they make a passkey wallet,
//! then that wallet's Stellar address ("C…"). `claim` moves what the old id holds to the new address.
//!
//! One owner sets the rules (operators, mint limits, pause, upgrades); operators write. If an operator key ever
//! leaks, the owner pauses the contract and swaps the operator, and the mint limits cap what it could do meanwhile.
use soroban_sdk::{contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address, BytesN, Env, String, Vec};

const DAY_SECS: u64 = 86_400;
/// About 5 seconds a ledger
const LEDGERS_PER_DAY: u32 = 17_280;
/// Entries are kept alive for about 120 days, topped up whenever they're touched and under 30 days are left
const TTL_THRESHOLD: u32 = 30 * LEDGERS_PER_DAY;
const TTL_EXTEND_TO: u32 = 120 * LEDGERS_PER_DAY;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotOwner = 1,
    NotOperator = 2,
    Paused = 3,
    Retired = 4,
    TokenTaken = 5,
    BadTicker = 6,
    UnknownToken = 7,
    ZeroAmount = 8,
    OverMintLimit = 9,
    OverDailyLimit = 10,
    NotEnough = 11,
    MissingHolder = 12,
    ReceiptExists = 13,
    OrderHasReceipt = 14,
    NoReceipt = 15,
    BadStatus = 16,
    NotPendingOwner = 17,
    BadHolder = 18,
    WrongOwner = 19,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum OpKind {
    Mint,
    Burn,
    Move,
}

/// One change to balances, as the API batches them
#[contracttype]
#[derive(Clone, Debug)]
pub struct Op {
    pub kind: OpKind,
    pub token_id: String,
    pub from: Option<String>,
    pub to: Option<String>,
    pub amount: i128,
    /// The order or review this change belongs to, e.g. "SO-1024"
    pub memo: String,
    /// The API's queue number for this change; batches send them in rising order
    pub seq: u64,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Paid,
    Shipped,
    Delivered,
    Refunded,
}

impl Status {
    /// Forward only, and a refund ends it
    fn can_follow(self, before: Status) -> bool {
        matches!(
            (before, self),
            (Status::Paid, Status::Shipped) | (Status::Paid, Status::Delivered) | (Status::Shipped, Status::Delivered) | (Status::Paid, Status::Refunded) | (Status::Shipped, Status::Refunded)
        )
    }
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Receipt {
    pub owner: String,
    pub store_id: String,
    pub store_name: String,
    pub order: String,
    pub fingerprint: BytesN<32>,
    pub status: Status,
    pub issued_at: u64,
    pub updated_at: u64,
}

/// What the operator sends to issue one receipt
#[contracttype]
#[derive(Clone, Debug)]
pub struct Issue {
    pub token_id: String,
    pub owner: String,
    pub store_id: String,
    pub store_name: String,
    pub order: String,
    pub fingerprint: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Limits {
    pub max_mint_per_op: i128,
    pub max_mint_per_day: i128,
    pub minted_today: i128,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    // Instance: the rules
    Owner,
    PendingOwner,
    Operator(Address),
    Paused,
    Retired,
    MaxPerOp,
    MaxPerDay,
    MintedToday,
    MintDay,
    LastSeq,
    TokenCount,
    ReceiptCount,
    // Persistent: tokens and receipts
    Ticker(String),
    Supply(String),
    Balance(String, String),
    Receipt(String),
    ByOrder(String),
}

// Events, as explorers and indexers read them

#[contractevent]
pub struct TokenRegistered {
    #[topic]
    pub token_id: String,
    pub ticker: String,
}

#[contractevent]
pub struct Minted {
    #[topic]
    pub token_id: String,
    #[topic]
    pub to: String,
    pub amount: i128,
    pub memo: String,
}

#[contractevent]
pub struct Burned {
    #[topic]
    pub token_id: String,
    #[topic]
    pub from: String,
    pub amount: i128,
    pub memo: String,
}

#[contractevent]
pub struct Moved {
    #[topic]
    pub token_id: String,
    #[topic]
    pub from: String,
    #[topic]
    pub to: String,
    pub amount: i128,
    pub memo: String,
}

#[contractevent]
pub struct ReceiptIssued {
    #[topic]
    pub token_id: String,
    #[topic]
    pub owner: String,
    pub order: String,
}

#[contractevent]
pub struct ReceiptStatus {
    #[topic]
    pub token_id: String,
    pub order: String,
    pub status: Status,
}

#[contractevent]
pub struct Claimed {
    #[topic]
    pub from: String,
    #[topic]
    pub to: String,
}

#[contract]
pub struct Sotechy;

#[contractimpl]
impl Sotechy {
    pub fn __constructor(env: Env, owner: Address, operator: Address, max_mint_per_op: i128, max_mint_per_day: i128) {
        let s = env.storage().instance();
        s.set(&Key::Owner, &owner);
        s.set(&Key::Operator(operator), &true);
        s.set(&Key::MaxPerOp, &max_mint_per_op);
        s.set(&Key::MaxPerDay, &max_mint_per_day);
        bump_instance(&env);
    }

    // ---------------------------------------------------------------------------------------------------------
    // Owner: the rules
    // ---------------------------------------------------------------------------------------------------------

    pub fn set_operator(env: Env, operator: Address, allowed: bool) {
        only_owner(&env);
        if allowed {
            env.storage().instance().set(&Key::Operator(operator), &true);
        } else {
            env.storage().instance().remove(&Key::Operator(operator));
        }
    }

    pub fn set_limits(env: Env, max_mint_per_op: i128, max_mint_per_day: i128) {
        only_owner(&env);
        env.storage().instance().set(&Key::MaxPerOp, &max_mint_per_op);
        env.storage().instance().set(&Key::MaxPerDay, &max_mint_per_day);
    }

    pub fn set_paused(env: Env, paused: bool) {
        only_owner(&env);
        if flag(&env, &Key::Retired) {
            panic_with_error!(&env, Error::Retired);
        }
        env.storage().instance().set(&Key::Paused, &paused);
    }

    /// For good, when moving to a new contract
    pub fn retire(env: Env) {
        only_owner(&env);
        env.storage().instance().set(&Key::Retired, &true);
        env.storage().instance().set(&Key::Paused, &true);
    }

    pub fn transfer_ownership(env: Env, to: Address) {
        only_owner(&env);
        env.storage().instance().set(&Key::PendingOwner, &to);
    }

    pub fn accept_ownership(env: Env) {
        let pending: Option<Address> = env.storage().instance().get(&Key::PendingOwner);
        let Some(to) = pending else { panic_with_error!(&env, Error::NotPendingOwner) };
        to.require_auth();
        env.storage().instance().set(&Key::Owner, &to);
        env.storage().instance().remove(&Key::PendingOwner);
    }

    /// Replaces the contract's code, keeping everything it holds
    pub fn upgrade(env: Env, wasm_hash: BytesN<32>) {
        only_owner(&env);
        env.deployer().update_current_contract_wasm(wasm_hash);
    }

    // ---------------------------------------------------------------------------------------------------------
    // Operator: store tokens
    // ---------------------------------------------------------------------------------------------------------

    /// A new store's token, e.g. ("2", "YOURSTORE")
    pub fn register_token(env: Env, operator: Address, token_id: String, ticker: String) {
        only_operator(&env, &operator);
        let key = Key::Ticker(token_id.clone());
        if env.storage().persistent().has(&key) {
            panic_with_error!(&env, Error::TokenTaken);
        }
        if ticker.len() == 0 || ticker.len() > 16 {
            panic_with_error!(&env, Error::BadTicker);
        }
        env.storage().persistent().set(&key, &ticker);
        bump(&env, &key);
        let supply = Key::Supply(token_id.clone());
        env.storage().persistent().set(&supply, &0i128);
        bump(&env, &supply);
        let count: u32 = env.storage().instance().get(&Key::TokenCount).unwrap_or(0);
        env.storage().instance().set(&Key::TokenCount, &(count + 1));
        TokenRegistered { token_id, ticker }.publish(&env);
    }

    /// Applies several changes in one transaction (the API batches what's waiting). Changes at or below the last
    /// queue number applied are already here, so they're skipped: a batch sent again after a lost reply can't
    /// mint twice.
    pub fn apply_ops(env: Env, operator: Address, ops: Vec<Op>) {
        only_operator(&env, &operator);
        let mut last: u64 = env.storage().instance().get(&Key::LastSeq).unwrap_or(0);
        for op in ops.iter() {
            if op.seq != 0 && op.seq <= last {
                continue;
            }
            if op.seq != 0 {
                last = op.seq;
            }
            apply(&env, op);
        }
        env.storage().instance().set(&Key::LastSeq, &last);
    }

    /// Moves everything an old holder id has to a new one (a customer's passkey wallet): the listed store tokens'
    /// balances and the listed receipts
    pub fn claim(env: Env, operator: Address, from: String, to: String, token_ids: Vec<String>, receipt_ids: Vec<String>) {
        only_operator(&env, &operator);
        check_holder(&env, &to);
        for token_id in token_ids.iter() {
            let has = balance_of(&env, &token_id, &from);
            if has > 0 {
                set_balance(&env, &token_id, &from, 0);
                let now = balance_of(&env, &token_id, &to);
                set_balance(&env, &token_id, &to, now + has);
            }
        }
        for token_id in receipt_ids.iter() {
            let key = Key::Receipt(token_id.clone());
            let mut r: Receipt = env.storage().persistent().get(&key).unwrap_or_else(|| panic_with_error!(&env, Error::NoReceipt));
            if r.owner != from {
                panic_with_error!(&env, Error::WrongOwner);
            }
            r.owner = to.clone();
            env.storage().persistent().set(&key, &r);
            bump(&env, &key);
        }
        Claimed { from, to }.publish(&env);
    }

    // ---------------------------------------------------------------------------------------------------------
    // Operator: receipts
    // ---------------------------------------------------------------------------------------------------------

    /// Issues receipts for paid orders, one per order
    pub fn issue(env: Env, operator: Address, list: Vec<Issue>) {
        only_operator(&env, &operator);
        let now = env.ledger().timestamp();
        let mut count: u32 = env.storage().instance().get(&Key::ReceiptCount).unwrap_or(0);
        for r in list.iter() {
            check_holder(&env, &r.owner);
            let key = Key::Receipt(r.token_id.clone());
            if r.token_id.len() == 0 || env.storage().persistent().has(&key) {
                panic_with_error!(&env, Error::ReceiptExists);
            }
            let by_order = Key::ByOrder(r.order.clone());
            if env.storage().persistent().has(&by_order) {
                panic_with_error!(&env, Error::OrderHasReceipt);
            }
            env.storage().persistent().set(&by_order, &r.token_id);
            bump(&env, &by_order);
            let receipt = Receipt { owner: r.owner.clone(), store_id: r.store_id, store_name: r.store_name, order: r.order.clone(), fingerprint: r.fingerprint, status: Status::Paid, issued_at: now, updated_at: now };
            env.storage().persistent().set(&key, &receipt);
            bump(&env, &key);
            count += 1;
            ReceiptIssued { token_id: r.token_id, owner: r.owner, order: r.order }.publish(&env);
        }
        env.storage().instance().set(&Key::ReceiptCount, &count);
    }

    /// Moves a receipt on as its order does. The fingerprint is replaced when the final receipt differs (e.g. on
    /// delivery or a refund).
    pub fn set_status(env: Env, operator: Address, token_id: String, status: Status, fingerprint: Option<BytesN<32>>) {
        only_operator(&env, &operator);
        let key = Key::Receipt(token_id.clone());
        let mut r: Receipt = env.storage().persistent().get(&key).unwrap_or_else(|| panic_with_error!(&env, Error::NoReceipt));
        if !status.can_follow(r.status) {
            panic_with_error!(&env, Error::BadStatus);
        }
        if let Some(f) = fingerprint {
            r.fingerprint = f;
        }
        r.status = status;
        r.updated_at = env.ledger().timestamp();
        env.storage().persistent().set(&key, &r);
        bump(&env, &key);
        ReceiptStatus { token_id, order: r.order, status }.publish(&env);
    }

    // ---------------------------------------------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------------------------------------------

    pub fn owner(env: Env) -> Address {
        env.storage().instance().get(&Key::Owner).unwrap()
    }

    pub fn is_operator(env: Env, account: Address) -> bool {
        env.storage().instance().has(&Key::Operator(account))
    }

    pub fn is_paused(env: Env) -> bool {
        flag(&env, &Key::Paused)
    }

    pub fn ticker(env: Env, token_id: String) -> Option<String> {
        env.storage().persistent().get(&Key::Ticker(token_id))
    }

    pub fn supply(env: Env, token_id: String) -> i128 {
        env.storage().persistent().get(&Key::Supply(token_id)).unwrap_or(0)
    }

    pub fn balance(env: Env, holder: String, token_id: String) -> i128 {
        balance_of(&env, &token_id, &holder)
    }

    pub fn balances(env: Env, holder: String, token_ids: Vec<String>) -> Vec<i128> {
        let mut out = Vec::new(&env);
        for id in token_ids.iter() {
            out.push_back(balance_of(&env, &id, &holder));
        }
        out
    }

    pub fn limits(env: Env) -> Limits {
        let s = env.storage().instance();
        let today = env.ledger().timestamp() / DAY_SECS;
        let day: u64 = s.get(&Key::MintDay).unwrap_or(0);
        let minted: i128 = if day == today { s.get(&Key::MintedToday).unwrap_or(0) } else { 0 };
        Limits { max_mint_per_op: s.get(&Key::MaxPerOp).unwrap_or(0), max_mint_per_day: s.get(&Key::MaxPerDay).unwrap_or(0), minted_today: minted }
    }

    pub fn last_seq(env: Env) -> u64 {
        env.storage().instance().get(&Key::LastSeq).unwrap_or(0)
    }

    pub fn token_count(env: Env) -> u32 {
        env.storage().instance().get(&Key::TokenCount).unwrap_or(0)
    }

    pub fn receipt_count(env: Env) -> u32 {
        env.storage().instance().get(&Key::ReceiptCount).unwrap_or(0)
    }

    pub fn receipt(env: Env, token_id: String) -> Option<Receipt> {
        env.storage().persistent().get(&Key::Receipt(token_id))
    }

    pub fn receipt_of_order(env: Env, order: String) -> Option<String> {
        env.storage().persistent().get(&Key::ByOrder(order))
    }

    /// True when a full receipt's fingerprint is the one recorded for this receipt
    pub fn verify(env: Env, token_id: String, fingerprint: BytesN<32>) -> bool {
        let r: Option<Receipt> = env.storage().persistent().get(&Key::Receipt(token_id));
        r.is_some_and(|r| r.fingerprint == fingerprint)
    }
}

// -------------------------------------------------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------------------------------------------------

fn flag(env: &Env, key: &Key) -> bool {
    env.storage().instance().get(key).unwrap_or(false)
}

fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn bump(env: &Env, key: &Key) {
    env.storage().persistent().extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn only_owner(env: &Env) {
    let owner: Address = env.storage().instance().get(&Key::Owner).unwrap();
    owner.require_auth();
    bump_instance(env);
}

fn only_operator(env: &Env, operator: &Address) {
    operator.require_auth();
    if flag(env, &Key::Paused) {
        panic_with_error!(env, Error::Paused);
    }
    if !env.storage().instance().has(&Key::Operator(operator.clone())) {
        panic_with_error!(env, Error::NotOperator);
    }
    bump_instance(env);
}

/// A holder id: 1 to 64 characters (a 0x wallet id is 42, a Stellar address 56)
fn check_holder(env: &Env, holder: &String) {
    if holder.len() == 0 || holder.len() > 64 {
        panic_with_error!(env, Error::BadHolder);
    }
}

fn balance_of(env: &Env, token_id: &String, holder: &String) -> i128 {
    env.storage().persistent().get(&Key::Balance(token_id.clone(), holder.clone())).unwrap_or(0)
}

fn set_balance(env: &Env, token_id: &String, holder: &String, amount: i128) {
    let key = Key::Balance(token_id.clone(), holder.clone());
    if amount == 0 {
        env.storage().persistent().remove(&key);
    } else {
        env.storage().persistent().set(&key, &amount);
        bump(env, &key);
    }
}

fn take(env: &Env, token_id: &String, from: &String, amount: i128) {
    let has = balance_of(env, token_id, from);
    if has < amount {
        panic_with_error!(env, Error::NotEnough);
    }
    set_balance(env, token_id, from, has - amount);
}

fn add_supply(env: &Env, token_id: &String, delta: i128) {
    let key = Key::Supply(token_id.clone());
    let supply: i128 = env.storage().persistent().get(&key).unwrap_or(0);
    env.storage().persistent().set(&key, &(supply + delta));
    bump(env, &key);
}

fn apply(env: &Env, op: Op) {
    if !env.storage().persistent().has(&Key::Ticker(op.token_id.clone())) {
        panic_with_error!(env, Error::UnknownToken);
    }
    let amount = op.amount;
    if amount <= 0 {
        panic_with_error!(env, Error::ZeroAmount);
    }
    match op.kind {
        OpKind::Mint => {
            let to = op.to.unwrap_or_else(|| panic_with_error!(env, Error::MissingHolder));
            check_holder(env, &to);
            let s = env.storage().instance();
            let max_op: i128 = s.get(&Key::MaxPerOp).unwrap_or(0);
            if amount > max_op {
                panic_with_error!(env, Error::OverMintLimit);
            }
            let today = env.ledger().timestamp() / DAY_SECS;
            let day: u64 = s.get(&Key::MintDay).unwrap_or(0);
            let minted: i128 = if day == today { s.get(&Key::MintedToday).unwrap_or(0) } else { 0 };
            let would_be = minted + amount;
            if would_be > s.get::<_, i128>(&Key::MaxPerDay).unwrap_or(0) {
                panic_with_error!(env, Error::OverDailyLimit);
            }
            s.set(&Key::MintDay, &today);
            s.set(&Key::MintedToday, &would_be);
            let has = balance_of(env, &op.token_id, &to);
            set_balance(env, &op.token_id, &to, has + amount);
            add_supply(env, &op.token_id, amount);
            Minted { token_id: op.token_id, to, amount, memo: op.memo }.publish(env);
        }
        OpKind::Burn => {
            let from = op.from.unwrap_or_else(|| panic_with_error!(env, Error::MissingHolder));
            take(env, &op.token_id, &from, amount);
            add_supply(env, &op.token_id, -amount);
            Burned { token_id: op.token_id, from, amount, memo: op.memo }.publish(env);
        }
        OpKind::Move => {
            let from = op.from.unwrap_or_else(|| panic_with_error!(env, Error::MissingHolder));
            let to = op.to.unwrap_or_else(|| panic_with_error!(env, Error::MissingHolder));
            check_holder(env, &to);
            take(env, &op.token_id, &from, amount);
            let has = balance_of(env, &op.token_id, &to);
            set_balance(env, &op.token_id, &to, has + amount);
            Moved { token_id: op.token_id, from, to, amount, memo: op.memo }.publish(env);
        }
    }
}

#[cfg(test)]
mod test;

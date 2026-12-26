// The tables the Stellar module uses, from Sotechy's Drizzle schema.
import { index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/**
 * Every change to record on chain, written once by the API and picked up by the queue: token changes (mint, burn,
 * move) and receipt steps. The Stellar columns say when it reached Stellar, or why it hasn't yet.
 */
export const chainOps = pgTable(
  "chain_ops",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** "tokens" or "receipts" */
    contract: text().notNull(),
    /** mint, burn, move, receipt (the full receipt, at delivery), receipt_step (paid, shipped, refunded) */
    kind: text().notNull(),
    /** The ledger entry or receipt it comes from, so it's never queued twice */
    sourceId: text().notNull(),
    data: jsonb().$type<Record<string, string | number>>().notNull(),
    ref: text().notNull(),
    stellarTx: text(),
    stellarAt: timestamp({ withTimezone: true }),
    stellarError: text(),
    stellarTries: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.contract, t.kind, t.sourceId), index().on(t.stellarAt)],
);

/** A shopper's passkey wallet on Stellar */
export const stellarWallets = pgTable("stellar_wallets", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** The shopper's id in Sotechy's token ledger */
  sotechyAddress: text().notNull().unique(),
  /** The smart account's Stellar address (C…) */
  contractId: text().notNull().unique(),
  credentialId: text().notNull(),
  deployTx: text(),
  /** When the store tokens they already had were put on the wallet */
  syncedAt: timestamp({ withTimezone: true }),
  createdAt: createdAt(),
});

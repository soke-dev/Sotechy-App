-- Stellar (26 December 2026): receipts recorded as Sotechy transactions, store tokens on shoppers' passkey wallets
CREATE TABLE "stellar_wallets" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"sotechy_address" text NOT NULL,
	"contract_id" text NOT NULL,
	"credential_id" text NOT NULL,
	"deploy_tx" text,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stellar_wallets_sotechyAddress_unique" UNIQUE("sotechy_address"),
	CONSTRAINT "stellar_wallets_contractId_unique" UNIQUE("contract_id")
);
--> statement-breakpoint
ALTER TABLE "chain_ops" ADD COLUMN "stellar_tx" text;--> statement-breakpoint
ALTER TABLE "chain_ops" ADD COLUMN "stellar_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chain_ops" ADD COLUMN "stellar_error" text;--> statement-breakpoint
ALTER TABLE "chain_ops" ADD COLUMN "stellar_tries" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "stellar_wallets" ADD CONSTRAINT "stellar_wallets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chain_ops_stellar_at_index" ON "chain_ops" USING btree ("stellar_at");--> statement-breakpoint
-- Stellar starts now: what's already in the queue stays off it (tokens reach a passkey wallet when it's made)
UPDATE "chain_ops" SET "stellar_tx" = 'n/a', "stellar_at" = now();

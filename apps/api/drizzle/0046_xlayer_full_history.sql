-- X Layer gets the whole history after all (1 December 2026): the token changes and receipts that 0045 left off, and any
-- spend skipped there for want of those older tokens, go back in the queue and are written oldest first. Copies made
-- when a contract on another chain moved (source ids "v<n>:…") and NEAR-only steps stay off X Layer.
UPDATE "chain_ops" SET "xlayer_tx" = NULL, "xlayer_at" = NULL, "xlayer_error" = NULL, "xlayer_tries" = 0
WHERE "xlayer_tx" = 'n/a' AND "kind" IN ('mint', 'burn', 'move', 'receipt') AND "source_id" !~ '^v[0-9]+:';

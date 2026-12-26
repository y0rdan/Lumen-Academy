-- Certification code on decks. Current Lumen queries read and write decks.cert.
-- Additive only. Existing rows default to '' so older decks keep working.
-- SQLite cannot ADD COLUMN IF NOT EXISTS. Inspect PRAGMA table_info(decks)
-- before applying this by hand. If cert already exists, skip the ALTER and
-- still create the index.

ALTER TABLE decks ADD COLUMN cert TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS decks_cert_idx ON decks(user_id, cert);

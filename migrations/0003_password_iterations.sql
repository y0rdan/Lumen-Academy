-- Store the PBKDF2 iteration count used for each password hash.
-- Additive only. Existing rows default to 100000, which is what Lumen used
-- before this column existed, so those hashes keep verifying.
-- SQLite cannot ADD COLUMN IF NOT EXISTS. Wrangler records this file after it
-- succeeds, so an existing lumen-db that already applied 0003 skips it.

ALTER TABLE users ADD COLUMN password_iterations INTEGER NOT NULL DEFAULT 100000;

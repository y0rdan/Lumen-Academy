-- Store the PBKDF2 iteration count used for each password hash.
-- Additive only. Existing rows default to 100000, which is what Lumen used
-- before this column existed, so those hashes keep verifying.

ALTER TABLE users ADD COLUMN password_iterations INTEGER NOT NULL DEFAULT 100000;

-- Store the PBKDF2 iteration count used for each password hash.
-- Additive only. Existing rows default to 100000 so hashes created before
-- this column keep verifying. A fresh database applies 0001 first, then this.

ALTER TABLE users ADD COLUMN password_iterations INTEGER NOT NULL DEFAULT 100000;

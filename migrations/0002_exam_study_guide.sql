-- Exam simulator, study guide, and missed-question drills.
-- Apply with: npx wrangler d1 migrations apply lumen-db --remote
-- Additive only. Existing decks, cards, quiz attempts, and accounts keep working.
-- SQLite cannot ADD COLUMN IF NOT EXISTS. Wrangler records this file after it
-- succeeds, so an existing lumen-db that already applied 0002 skips it.

ALTER TABLE decks ADD COLUMN study_guide TEXT;
ALTER TABLE decks ADD COLUMN exam_questions TEXT;

ALTER TABLE study_progress ADD COLUMN exam_attempts_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE study_progress ADD COLUMN missed_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE study_progress ADD COLUMN mastered_json TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS exam_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  deck_id TEXT,
  mode TEXT NOT NULL,
  correct INTEGER NOT NULL,
  total INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  readiness INTEGER NOT NULL,
  topic_stats TEXT NOT NULL DEFAULT '[]',
  missed_ids TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS exam_user_idx ON exam_attempts(user_id, created_at);

CREATE TABLE IF NOT EXISTS missed_questions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  prompt TEXT NOT NULL,
  choices_json TEXT NOT NULL,
  correct_choice_id TEXT NOT NULL,
  explanation TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  misses INTEGER NOT NULL DEFAULT 1,
  last_missed_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS missed_user_idx ON missed_questions(user_id, deck_id);

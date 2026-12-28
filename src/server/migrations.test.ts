import { describe, expect, it } from 'vitest'
import sql0001 from '../../migrations/0001_init.sql?raw'
import sql0002 from '../../migrations/0002_exam_study_guide.sql?raw'
import sql0003 from '../../migrations/0003_password_iterations.sql?raw'
import sql0004 from '../../migrations/0004_deck_cert.sql?raw'
import sql0005 from '../../migrations/0005_generation_cache.sql?raw'
import wranglerConfig from '../../wrangler.toml?raw'

const migrations = [sql0001, sql0002, sql0003, sql0004, sql0005]
const schema = migrations.join('\n')

describe('D1 migrations', () => {
  it('binds the Worker to Lumen’s own D1 database', () => {
    expect(wranglerConfig).toContain('database_name = "lumen-db"')
    expect(wranglerConfig).toContain('database_id = "b228dacd-e38c-4d14-9131-853e5f647f30"')
    expect(wranglerConfig).not.toContain('1c7832aa-9471-4030-8c2b-13101bb41de2')
  })

  it('keeps every migration additive', () => {
    for (const sql of migrations) {
      expect(sql).not.toMatch(/\b(DROP|TRUNCATE)\b/i)
    }
    expect(sql0001).toMatch(/CREATE TABLE IF NOT EXISTS users/)
    expect(sql0001).toMatch(/CREATE TABLE IF NOT EXISTS decks/)
    expect(sql0002).toMatch(/ALTER TABLE decks ADD COLUMN study_guide TEXT/)
    expect(sql0002).toMatch(/ALTER TABLE decks ADD COLUMN exam_questions TEXT/)
    expect(sql0002).toMatch(/CREATE TABLE IF NOT EXISTS exam_attempts/)
    expect(sql0002).toMatch(/CREATE TABLE IF NOT EXISTS missed_questions/)
    expect(sql0003).toMatch(/ALTER TABLE users ADD COLUMN password_iterations INTEGER NOT NULL DEFAULT 100000/)
    expect(sql0004).toMatch(/ALTER TABLE decks ADD COLUMN cert TEXT NOT NULL DEFAULT ''/)
    expect(sql0005).toMatch(/CREATE TABLE IF NOT EXISTS generation_cache/)
  })

  it('covers every table and column current Worker queries expect', () => {
    for (const name of [
      'users',
      'sessions',
      'password_resets',
      'decks',
      'cards',
      'study_progress',
      'quiz_attempts',
      'exam_attempts',
      'missed_questions',
      'usage_events',
      'stripe_events',
      'rate_limits',
      'generation_cache',
    ]) {
      expect(schema).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS ${name}`))
    }
    expect(schema).toMatch(/password_iterations INTEGER NOT NULL DEFAULT 100000/)
    expect(schema).toMatch(/study_guide TEXT/)
    expect(schema).toMatch(/exam_questions TEXT/)
    expect(schema).toMatch(/exam_attempts_json TEXT NOT NULL DEFAULT '\[\]'/)
    expect(schema).toMatch(/missed_json TEXT NOT NULL DEFAULT '\[\]'/)
    expect(schema).toMatch(/mastered_json TEXT NOT NULL DEFAULT '\[\]'/)
    expect(schema).toMatch(/cert TEXT NOT NULL DEFAULT ''/)
  })
})

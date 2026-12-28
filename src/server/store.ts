import { parseExamAttempts, parseExamQuestions, parseMasteredIds, parseMissed, parseStudyGuide } from '../lib/studyPersist'
import type { Card, ExamAttempt, ExamQuestion, MissedQuestion, Progress, QuizAttempt, StudyGuide } from '../types'

export interface D1Exec {
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>
}

export interface D1Statement {
  bind(...values: unknown[]): D1Exec
}

export interface D1Database {
  prepare(query: string): D1Statement
}

export interface UserRecord {
  id: string
  email: string
  passwordHash: string
  passwordSalt: string
  passwordIterations: number
  plan: 'free' | 'pro'
  planStatus: string
  stripeCustomerId: string | null
  stripeSubscriptionId: string | null
  currentPeriodEnd: string | null
  createdAt: string
  updatedAt: string
}

export interface SessionRecord {
  id: string
  userId: string
  expiresAt: string
  createdAt: string
}

export interface ResetRecord {
  id: string
  userId: string
  tokenHash: string
  expiresAt: string
  usedAt: string | null
  createdAt: string
}

export interface DeckRecord {
  id: string
  userId: string
  title: string
  description: string
  language: 'en' | 'es'
  source: string
  sourceLabel: string
  cert: string
  demo: boolean
  createdAt: string
  cards: Card[]
  examQuestions: ExamQuestion[]
  studyGuide: StudyGuide | null
}

export interface UsageFilter {
  userId: string | null
  ipHash: string | null
  since: string
}

export interface RateHit {
  allowed: boolean
  retryAfterSec: number
}

const emptyProgress = (): Progress => ({
  streak: 0,
  lastStudyDate: null,
  reviewsTotal: 0,
  againCount: 0,
  hardCount: 0,
  goodCount: 0,
  easyCount: 0,
  quizAttempts: [],
  examAttempts: [],
  missed: [],
  masteredIds: [],
})

export interface AppStore {
  createUser(user: UserRecord): Promise<'ok' | 'exists'>
  findUserByEmail(email: string): Promise<UserRecord | null>
  findUserById(id: string): Promise<UserRecord | null>
  findUserByStripeCustomer(customerId: string): Promise<UserRecord | null>
  updateUser(id: string, patch: Partial<UserRecord>): Promise<void>
  createSession(session: SessionRecord): Promise<void>
  findSession(id: string): Promise<SessionRecord | null>
  deleteSession(id: string): Promise<void>
  deleteUserSessions(userId: string): Promise<void>
  createReset(reset: ResetRecord): Promise<void>
  findResetByHash(hash: string): Promise<ResetRecord | null>
  markResetUsed(id: string, usedAt: string): Promise<void>
  listDecks(userId: string): Promise<DeckRecord[]>
  getDeck(userId: string, id: string): Promise<DeckRecord | null>
  countUserDecks(userId: string): Promise<number>
  insertDeck(deck: DeckRecord): Promise<void>
  replaceDeck(deck: DeckRecord): Promise<boolean>
  deleteDeck(userId: string, id: string): Promise<boolean>
  updateCard(userId: string, deckId: string, card: Card): Promise<boolean>
  getProgress(userId: string): Promise<Progress>
  saveProgress(userId: string, progress: Progress): Promise<void>
  recordQuiz(userId: string, attempt: QuizAttempt): Promise<void>
  claimStripeEvent(id: string, type: string, createdAt: string): Promise<'new' | 'duplicate'>
  releaseStripeEvent(id: string): Promise<void>
  countGenerations(filter: UsageFilter): Promise<number>
  recordGeneration(event: { id: string; userId: string | null; ipHash: string | null; createdAt: string }): Promise<void>
  reserveGeneration(
    event: { id: string; userId: string | null; ipHash: string | null; createdAt: string },
    cap: number,
    since: string,
  ): Promise<boolean>
  releaseGeneration(id: string): Promise<void>
  getGenerationCache(cacheKey: string): Promise<string | null>
  putGenerationCache(cacheKey: string, payload: string, createdAt: string): Promise<void>
  hitRate(key: string, limit: number, windowMs: number, now: number): Promise<RateHit>
  peekRate(key: string, limit: number, windowMs: number, now: number): Promise<RateHit>
  releaseRate(key: string, windowMs: number, now: number): Promise<void>
  clearRate(key: string): Promise<void>
  touchSession(id: string, expiresAt: string): Promise<void>
  deleteAccount(userId: string): Promise<void>
}

function userDeck(deck: { source: string }): boolean {
  return deck.source !== 'starter'
}

export class MemoryStore implements AppStore {
  users = new Map<string, UserRecord>()
  sessions = new Map<string, SessionRecord>()
  resets = new Map<string, ResetRecord>()
  decks = new Map<string, DeckRecord>()
  progress = new Map<string, Progress>()
  events = new Map<string, string>()
  usage: Array<{ id: string; userId: string | null; ipHash: string | null; createdAt: string }> = []
  cache = new Map<string, string>()
  rates = new Map<string, { start: number; count: number }>()

  async createUser(user: UserRecord): Promise<'ok' | 'exists'> {
    for (const existing of this.users.values()) {
      if (existing.email === user.email) return 'exists'
    }
    this.users.set(user.id, { ...user })
    return 'ok'
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    for (const user of this.users.values()) if (user.email === email) return { ...user }
    return null
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const user = this.users.get(id)
    return user ? { ...user } : null
  }

  async findUserByStripeCustomer(customerId: string): Promise<UserRecord | null> {
    for (const user of this.users.values()) {
      if (user.stripeCustomerId === customerId) return { ...user }
    }
    return null
  }

  async updateUser(id: string, patch: Partial<UserRecord>): Promise<void> {
    const user = this.users.get(id)
    if (!user) return
    this.users.set(id, { ...user, ...patch, id: user.id, email: patch.email ?? user.email })
  }

  async createSession(session: SessionRecord): Promise<void> {
    this.sessions.set(session.id, { ...session })
  }

  async findSession(id: string): Promise<SessionRecord | null> {
    const session = this.sessions.get(id)
    return session ? { ...session } : null
  }

  async deleteSession(id: string): Promise<void> {
    this.sessions.delete(id)
  }

  async deleteUserSessions(userId: string): Promise<void> {
    for (const [id, session] of this.sessions) if (session.userId === userId) this.sessions.delete(id)
  }

  async createReset(reset: ResetRecord): Promise<void> {
    this.resets.set(reset.tokenHash, { ...reset })
  }

  async findResetByHash(hash: string): Promise<ResetRecord | null> {
    const reset = this.resets.get(hash)
    return reset ? { ...reset } : null
  }

  async markResetUsed(id: string, usedAt: string): Promise<void> {
    for (const reset of this.resets.values()) {
      if (reset.id === id) reset.usedAt = usedAt
    }
  }

  async listDecks(userId: string): Promise<DeckRecord[]> {
    return [...this.decks.values()]
      .filter((deck) => deck.userId === userId)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .map(cloneDeck)
  }

  async getDeck(userId: string, id: string): Promise<DeckRecord | null> {
    const deck = this.decks.get(id)
    if (!deck || deck.userId !== userId) return null
    return cloneDeck(deck)
  }

  async countUserDecks(userId: string): Promise<number> {
    return [...this.decks.values()].filter((deck) => deck.userId === userId && userDeck(deck)).length
  }

  async insertDeck(deck: DeckRecord): Promise<void> {
    const existing = this.decks.get(deck.id)
    if (existing && existing.userId !== deck.userId) throw new Error('deck_conflict')
    this.decks.set(deck.id, cloneDeck(deck))
  }

  async replaceDeck(deck: DeckRecord): Promise<boolean> {
    const existing = this.decks.get(deck.id)
    if (!existing || existing.userId !== deck.userId) return false
    this.decks.set(deck.id, cloneDeck(deck))
    return true
  }

  async deleteDeck(userId: string, id: string): Promise<boolean> {
    const deck = this.decks.get(id)
    if (!deck || deck.userId !== userId) return false
    this.decks.delete(id)
    return true
  }

  async updateCard(userId: string, deckId: string, card: Card): Promise<boolean> {
    const deck = this.decks.get(deckId)
    if (!deck || deck.userId !== userId) return false
    const index = deck.cards.findIndex((item) => item.id === card.id)
    if (index < 0) return false
    deck.cards[index] = { ...card }
    return true
  }

  async getProgress(userId: string): Promise<Progress> {
    return structuredClone(this.progress.get(userId) ?? emptyProgress())
  }

  async saveProgress(userId: string, progress: Progress): Promise<void> {
    const next = structuredClone(progress)
    next.quizAttempts = next.quizAttempts.slice(0, 20)
    next.examAttempts = (next.examAttempts ?? []).slice(0, 30)
    next.missed = (next.missed ?? []).slice(0, 200)
    next.masteredIds = (next.masteredIds ?? []).slice(0, 400)
    this.progress.set(userId, next)
  }

  async recordQuiz(userId: string, attempt: QuizAttempt): Promise<void> {
    const progress = await this.getProgress(userId)
    progress.quizAttempts = [attempt, ...progress.quizAttempts.filter((item) => item.id !== attempt.id)].slice(0, 20)
    this.progress.set(userId, progress)
  }

  async claimStripeEvent(id: string, type: string, _createdAt: string): Promise<'new' | 'duplicate'> {
    if (this.events.has(id)) return 'duplicate'
    this.events.set(id, type)
    return 'new'
  }

  async releaseStripeEvent(id: string): Promise<void> {
    this.events.delete(id)
  }

  async countGenerations(filter: UsageFilter): Promise<number> {
    return this.usage.filter((event) => {
      if (event.createdAt < filter.since) return false
      if (filter.userId) return event.userId === filter.userId
      return Boolean(filter.ipHash) && event.ipHash === filter.ipHash
    }).length
  }

  async recordGeneration(event: { id: string; userId: string | null; ipHash: string | null; createdAt: string }): Promise<void> {
    this.usage.push(event)
  }

  async reserveGeneration(
    event: { id: string; userId: string | null; ipHash: string | null; createdAt: string },
    cap: number,
    since: string,
  ): Promise<boolean> {
    const used = this.usage.filter((item) => {
      if (item.createdAt < since) return false
      if (event.userId) return item.userId === event.userId
      return Boolean(event.ipHash) && item.ipHash === event.ipHash
    }).length
    if (used >= cap) return false
    this.usage.push(event)
    return true
  }

  async releaseGeneration(id: string): Promise<void> {
    this.usage = this.usage.filter((event) => event.id !== id)
  }

  async getGenerationCache(cacheKey: string): Promise<string | null> {
    return this.cache.get(cacheKey) ?? null
  }

  async putGenerationCache(cacheKey: string, payload: string, _createdAt: string): Promise<void> {
    this.cache.set(cacheKey, payload)
  }

  async hitRate(key: string, limit: number, windowMs: number, now: number): Promise<RateHit> {
    this.purgeRates(now)
    const current = this.rates.get(key)
    if (!current || now - current.start >= windowMs) {
      this.rates.set(key, { start: now, count: 1 })
      return { allowed: true, retryAfterSec: 0 }
    }
    if (current.count >= limit) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((current.start + windowMs - now) / 1000)) }
    }
    current.count += 1
    return { allowed: true, retryAfterSec: 0 }
  }

  async peekRate(key: string, limit: number, windowMs: number, now: number): Promise<RateHit> {
    this.purgeRates(now)
    const current = this.rates.get(key)
    if (!current || now - current.start >= windowMs) return { allowed: true, retryAfterSec: 0 }
    if (current.count >= limit) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((current.start + windowMs - now) / 1000)) }
    }
    return { allowed: true, retryAfterSec: 0 }
  }

  async releaseRate(key: string, windowMs: number, now: number): Promise<void> {
    this.purgeRates(now)
    const current = this.rates.get(key)
    if (!current || now - current.start >= windowMs) return
    current.count = Math.max(0, current.count - 1)
    if (current.count === 0) this.rates.delete(key)
  }

  async clearRate(key: string): Promise<void> {
    this.rates.delete(key)
  }

  async touchSession(id: string, expiresAt: string): Promise<void> {
    const session = this.sessions.get(id)
    if (!session) return
    session.expiresAt = expiresAt
  }

  async deleteAccount(userId: string): Promise<void> {
    for (const [id, deck] of this.decks) {
      if (deck.userId === userId) this.decks.delete(id)
    }
    this.progress.delete(userId)
    for (const [id, session] of this.sessions) {
      if (session.userId === userId) this.sessions.delete(id)
    }
    for (const [id, reset] of this.resets) {
      if (reset.userId === userId) this.resets.delete(id)
    }
    this.usage = this.usage.filter((event) => event.userId !== userId)
    this.users.delete(userId)
  }

  private purgeRates(now: number): void {
    const maxAge = 48 * 60 * 60 * 1000
    for (const [key, entry] of this.rates) {
      if (now - entry.start >= maxAge) this.rates.delete(key)
    }
  }
}

function cloneDeck(deck: DeckRecord): DeckRecord {
  return {
    ...deck,
    cards: deck.cards.map((card) => ({ ...card })),
    examQuestions: (deck.examQuestions ?? []).map((question) => ({
      ...question,
      choices: question.choices.map((choice) => ({ ...choice })),
    })),
    studyGuide: deck.studyGuide
      ? {
          summary: deck.studyGuide.summary,
          sections: deck.studyGuide.sections.map((section) => ({
            ...section,
            takeaways: [...section.takeaways],
            terms: section.terms.map((term) => ({ ...term })),
            formulas: [...section.formulas],
            examTips: [...section.examTips],
          })),
        }
      : null,
  }
}

const sharedMemory = new MemoryStore()

export function sharedStore(): MemoryStore {
  return sharedMemory
}

type UserRow = {
  id: string
  email: string
  password_hash: string
  password_salt: string
  password_iterations?: number | null
  plan: 'free' | 'pro'
  plan_status: string
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  current_period_end: string | null
  created_at: string
  updated_at: string
}

function rowToUser(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    passwordSalt: row.password_salt,
    passwordIterations: row.password_iterations && row.password_iterations > 0 ? row.password_iterations : 100_000,
    plan: row.plan === 'pro' ? 'pro' : 'free',
    planStatus: row.plan_status,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: row.stripe_subscription_id,
    currentPeriodEnd: row.current_period_end,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export class D1Store implements AppStore {
  constructor(private readonly db: D1Database) {}

  async createUser(user: UserRecord): Promise<'ok' | 'exists'> {
    const existing = await this.findUserByEmail(user.email)
    if (existing) return 'exists'
    await this.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, password_salt, password_iterations, plan, plan_status, stripe_customer_id, stripe_subscription_id, current_period_end, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        user.id,
        user.email,
        user.passwordHash,
        user.passwordSalt,
        user.passwordIterations || 100_000,
        user.plan,
        user.planStatus,
        user.stripeCustomerId,
        user.stripeSubscriptionId,
        user.currentPeriodEnd,
        user.createdAt,
        user.updatedAt,
      )
      .run()
    return 'ok'
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>()
    return row ? rowToUser(row) : null
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const row = await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>()
    return row ? rowToUser(row) : null
  }

  async findUserByStripeCustomer(customerId: string): Promise<UserRecord | null> {
    const row = await this.db.prepare('SELECT * FROM users WHERE stripe_customer_id = ?').bind(customerId).first<UserRow>()
    return row ? rowToUser(row) : null
  }

  async updateUser(id: string, patch: Partial<UserRecord>): Promise<void> {
    const current = await this.findUserById(id)
    if (!current) return
    const next = { ...current, ...patch, id: current.id }
    await this.db
      .prepare(
        `UPDATE users SET email = ?, password_hash = ?, password_salt = ?, password_iterations = ?, plan = ?, plan_status = ?, stripe_customer_id = ?, stripe_subscription_id = ?, current_period_end = ?, updated_at = ? WHERE id = ?`,
      )
      .bind(
        next.email,
        next.passwordHash,
        next.passwordSalt,
        next.passwordIterations || 100_000,
        next.plan,
        next.planStatus,
        next.stripeCustomerId,
        next.stripeSubscriptionId,
        next.currentPeriodEnd,
        next.updatedAt,
        id,
      )
      .run()
  }

  async createSession(session: SessionRecord): Promise<void> {
    await this.db
      .prepare('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .bind(session.id, session.userId, session.expiresAt, session.createdAt)
      .run()
  }

  async findSession(id: string): Promise<SessionRecord | null> {
    const row = await this.db
      .prepare('SELECT id, user_id, expires_at, created_at FROM sessions WHERE id = ?')
      .bind(id)
      .first<{ id: string; user_id: string; expires_at: string; created_at: string }>()
    if (!row) return null
    return { id: row.id, userId: row.user_id, expiresAt: row.expires_at, createdAt: row.created_at }
  }

  async deleteSession(id: string): Promise<void> {
    await this.db.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run()
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run()
  }

  async createReset(reset: ResetRecord): Promise<void> {
    await this.db
      .prepare('INSERT INTO password_resets (id, user_id, token_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(reset.id, reset.userId, reset.tokenHash, reset.expiresAt, reset.usedAt, reset.createdAt)
      .run()
  }

  async findResetByHash(hash: string): Promise<ResetRecord | null> {
    const row = await this.db
      .prepare('SELECT id, user_id, token_hash, expires_at, used_at, created_at FROM password_resets WHERE token_hash = ?')
      .bind(hash)
      .first<{ id: string; user_id: string; token_hash: string; expires_at: string; used_at: string | null; created_at: string }>()
    if (!row) return null
    return { id: row.id, userId: row.user_id, tokenHash: row.token_hash, expiresAt: row.expires_at, usedAt: row.used_at, createdAt: row.created_at }
  }

  async markResetUsed(id: string, usedAt: string): Promise<void> {
    await this.db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').bind(usedAt, id).run()
  }

  async listDecks(userId: string): Promise<DeckRecord[]> {
    const decks = await this.db
      .prepare(
        'SELECT id, user_id, title, description, language, source, source_label, cert, demo, created_at, study_guide, exam_questions FROM decks WHERE user_id = ? ORDER BY created_at DESC',
      )
      .bind(userId)
      .all<DeckRow>()
    const cards = await this.db
      .prepare('SELECT * FROM cards WHERE user_id = ? ORDER BY position ASC')
      .bind(userId)
      .all<CardRow>()
    return decks.results.map((row) => deckFromRows(row, cards.results.filter((card) => card.deck_id === row.id)))
  }

  async getDeck(userId: string, id: string): Promise<DeckRecord | null> {
    const row = await this.db
      .prepare(
        'SELECT id, user_id, title, description, language, source, source_label, cert, demo, created_at, study_guide, exam_questions FROM decks WHERE id = ? AND user_id = ?',
      )
      .bind(id, userId)
      .first<DeckRow>()
    if (!row) return null
    const cards = await this.db
      .prepare('SELECT * FROM cards WHERE deck_id = ? AND user_id = ? ORDER BY position ASC')
      .bind(id, userId)
      .all<CardRow>()
    return deckFromRows(row, cards.results)
  }

  async countUserDecks(userId: string): Promise<number> {
    const row = await this.db
      .prepare("SELECT COUNT(*) AS n FROM decks WHERE user_id = ? AND source != 'starter'")
      .bind(userId)
      .first<{ n: number }>()
    return Number(row?.n ?? 0)
  }

  async insertDeck(deck: DeckRecord): Promise<void> {
    const row = await this.db.prepare('SELECT user_id FROM decks WHERE id = ?').bind(deck.id).first<{ user_id: string }>()
    if (row && row.user_id !== deck.userId) throw new Error('deck_conflict')
    await this.writeDeck(deck, false)
  }

  async replaceDeck(deck: DeckRecord): Promise<boolean> {
    const existing = await this.getDeck(deck.userId, deck.id)
    if (!existing) return false
    await this.db.prepare('DELETE FROM cards WHERE deck_id = ? AND user_id = ?').bind(deck.id, deck.userId).run()
    await this.writeDeck(deck, true)
    return true
  }

  async deleteDeck(userId: string, id: string): Promise<boolean> {
    const existing = await this.getDeck(userId, id)
    if (!existing) return false
    await this.db.prepare('DELETE FROM cards WHERE deck_id = ? AND user_id = ?').bind(id, userId).run()
    await this.db.prepare('DELETE FROM decks WHERE id = ? AND user_id = ?').bind(id, userId).run()
    return true
  }

  async updateCard(userId: string, deckId: string, card: Card): Promise<boolean> {
    const owned = await this.getDeck(userId, deckId)
    if (!owned || !owned.cards.some((item) => item.id === card.id)) return false
    await this.db
      .prepare(
        `UPDATE cards SET front = ?, back = ?, explanation = ?, ease = ?, interval = ?, repetitions = ?, due = ?, lapses = ?
         WHERE id = ? AND deck_id = ? AND user_id = ?`,
      )
      .bind(card.front, card.back, card.explanation, card.ease, card.interval, card.repetitions, card.due, card.lapses, card.id, deckId, userId)
      .run()
    return true
  }

  async getProgress(userId: string): Promise<Progress> {
    const row = await this.db.prepare('SELECT * FROM study_progress WHERE user_id = ?').bind(userId).first<ProgressRow>()
    const quizzes = await this.db
      .prepare('SELECT id, deck_id, correct, total, duration_ms, created_at FROM quiz_attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .bind(userId)
      .all<{ id: string; deck_id: string | null; correct: number; total: number; duration_ms: number; created_at: string }>()
    const quizAttempts = quizzes.results.map((item) => ({
      id: item.id,
      deckId: item.deck_id,
      correct: item.correct,
      total: item.total,
      durationMs: item.duration_ms,
      createdAt: item.created_at,
    }))
    const examAttempts = parseExamAttempts(parseJson(row?.exam_attempts_json))
    const missed = parseMissed(parseJson(row?.missed_json))
    const masteredIds = parseMasteredIds(parseJson(row?.mastered_json))
    if (!row) return { ...emptyProgress(), quizAttempts, examAttempts, missed, masteredIds }
    return {
      streak: row.streak,
      lastStudyDate: row.last_study_date,
      reviewsTotal: row.reviews_total,
      againCount: row.again_count,
      hardCount: row.hard_count,
      goodCount: row.good_count,
      easyCount: row.easy_count,
      quizAttempts,
      examAttempts,
      missed,
      masteredIds,
    }
  }

  async saveProgress(userId: string, progress: Progress): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO study_progress (user_id, streak, last_study_date, reviews_total, again_count, hard_count, good_count, easy_count, exam_attempts_json, missed_json, mastered_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET streak = excluded.streak, last_study_date = excluded.last_study_date, reviews_total = excluded.reviews_total,
           again_count = excluded.again_count, hard_count = excluded.hard_count, good_count = excluded.good_count, easy_count = excluded.easy_count,
           exam_attempts_json = excluded.exam_attempts_json, missed_json = excluded.missed_json, mastered_json = excluded.mastered_json`,
      )
      .bind(
        userId,
        progress.streak,
        progress.lastStudyDate,
        progress.reviewsTotal,
        progress.againCount,
        progress.hardCount,
        progress.goodCount,
        progress.easyCount,
        JSON.stringify(progress.examAttempts ?? []),
        JSON.stringify(progress.missed ?? []),
        JSON.stringify(progress.masteredIds ?? []),
      )
      .run()
    await this.replaceExamRows(userId, progress.examAttempts ?? [], progress.missed ?? [])
    await this.db.prepare('DELETE FROM quiz_attempts WHERE user_id = ?').bind(userId).run()
    for (const attempt of progress.quizAttempts.slice(0, 20)) {
      await this.insertQuiz(userId, attempt)
    }
  }

  async recordQuiz(userId: string, attempt: QuizAttempt): Promise<void> {
    await this.db.prepare('DELETE FROM quiz_attempts WHERE id = ? AND user_id = ?').bind(attempt.id, userId).run()
    await this.insertQuiz(userId, attempt)
  }

  async claimStripeEvent(id: string, type: string, createdAt: string): Promise<'new' | 'duplicate'> {
    const existing = await this.db.prepare('SELECT id FROM stripe_events WHERE id = ?').bind(id).first<{ id: string }>()
    if (existing) return 'duplicate'
    await this.db.prepare('INSERT INTO stripe_events (id, event_type, created_at) VALUES (?, ?, ?)').bind(id, type, createdAt).run()
    return 'new'
  }

  async releaseStripeEvent(id: string): Promise<void> {
    await this.db.prepare('DELETE FROM stripe_events WHERE id = ?').bind(id).run()
  }

  async countGenerations(filter: UsageFilter): Promise<number> {
    const row = await this.db
      .prepare(
        `SELECT COUNT(*) AS n FROM usage_events WHERE kind = 'generate' AND created_at >= ?
         AND ((? IS NOT NULL AND user_id = ?) OR (? IS NULL AND ip_hash = ?))`,
      )
      .bind(filter.since, filter.userId, filter.userId, filter.userId, filter.ipHash)
      .first<{ n: number }>()
    return Number(row?.n ?? 0)
  }

  async recordGeneration(event: { id: string; userId: string | null; ipHash: string | null; createdAt: string }): Promise<void> {
    await this.db
      .prepare('INSERT INTO usage_events (id, user_id, ip_hash, kind, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(event.id, event.userId, event.ipHash, 'generate', event.createdAt)
      .run()
  }

  async reserveGeneration(
    event: { id: string; userId: string | null; ipHash: string | null; createdAt: string },
    cap: number,
    since: string,
  ): Promise<boolean> {
    const result = await this.db
      .prepare(
        `INSERT INTO usage_events (id, user_id, ip_hash, kind, created_at)
         SELECT ?, ?, ?, 'generate', ?
         WHERE (
           SELECT COUNT(*) FROM usage_events
           WHERE kind = 'generate' AND created_at >= ?
             AND ((? IS NOT NULL AND user_id = ?) OR (? IS NULL AND ip_hash = ?))
         ) < ?`,
      )
      .bind(
        event.id,
        event.userId,
        event.ipHash,
        event.createdAt,
        since,
        event.userId,
        event.userId,
        event.userId,
        event.ipHash,
        cap,
      )
      .run()
    return Number(result.meta?.changes ?? 0) > 0
  }

  async releaseGeneration(id: string): Promise<void> {
    await this.db.prepare('DELETE FROM usage_events WHERE id = ?').bind(id).run()
  }

  async getGenerationCache(cacheKey: string): Promise<string | null> {
    const row = await this.db
      .prepare('SELECT payload FROM generation_cache WHERE cache_key = ?')
      .bind(cacheKey)
      .first<{ payload: string }>()
    return row?.payload ?? null
  }

  async putGenerationCache(cacheKey: string, payload: string, createdAt: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO generation_cache (cache_key, payload, created_at) VALUES (?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, created_at = excluded.created_at`,
      )
      .bind(cacheKey, payload, createdAt)
      .run()
  }

  async hitRate(key: string, limit: number, windowMs: number, now: number): Promise<RateHit> {
    const windowStart = now - (now % windowMs)
    await this.purgeRates(now)
    await this.db
      .prepare(
        `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
         ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1`,
      )
      .bind(key, windowStart)
      .run()
    const row = await this.db
      .prepare('SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?')
      .bind(key, windowStart)
      .first<{ count: number }>()
    const count = Number(row?.count ?? 1)
    if (count > limit) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000)) }
    }
    return { allowed: true, retryAfterSec: 0 }
  }

  async peekRate(key: string, limit: number, windowMs: number, now: number): Promise<RateHit> {
    const windowStart = now - (now % windowMs)
    const row = await this.db
      .prepare('SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?')
      .bind(key, windowStart)
      .first<{ count: number }>()
    const count = Number(row?.count ?? 0)
    if (count >= limit) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000)) }
    }
    return { allowed: true, retryAfterSec: 0 }
  }

  async releaseRate(key: string, windowMs: number, now: number): Promise<void> {
    const windowStart = now - (now % windowMs)
    await this.db
      .prepare(
        `UPDATE rate_limits SET count = CASE WHEN count > 0 THEN count - 1 ELSE 0 END
         WHERE bucket = ? AND window_start = ?`,
      )
      .bind(key, windowStart)
      .run()
  }

  async clearRate(key: string): Promise<void> {
    await this.db.prepare('DELETE FROM rate_limits WHERE bucket = ?').bind(key).run()
  }

  async touchSession(id: string, expiresAt: string): Promise<void> {
    await this.db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').bind(expiresAt, id).run()
  }

  async deleteAccount(userId: string): Promise<void> {
    const statements = [
      'DELETE FROM cards WHERE user_id = ?',
      'DELETE FROM missed_questions WHERE user_id = ?',
      'DELETE FROM exam_attempts WHERE user_id = ?',
      'DELETE FROM quiz_attempts WHERE user_id = ?',
      'DELETE FROM decks WHERE user_id = ?',
      'DELETE FROM study_progress WHERE user_id = ?',
      'DELETE FROM password_resets WHERE user_id = ?',
      'DELETE FROM sessions WHERE user_id = ?',
      'DELETE FROM usage_events WHERE user_id = ?',
      'DELETE FROM users WHERE id = ?',
    ]
    for (const sql of statements) {
      await this.db.prepare(sql).bind(userId).run()
    }
  }

  private async purgeRates(now: number): Promise<void> {
    if (now % 17 !== 0) return
    const cutoff = now - 48 * 60 * 60 * 1000
    await this.db.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(cutoff).run()
  }

  private async writeDeck(deck: DeckRecord, replace: boolean): Promise<void> {
    if (replace) {
      await this.db
        .prepare(
          `UPDATE decks SET title = ?, description = ?, language = ?, source = ?, source_label = ?, cert = ?, demo = ?, study_guide = ?, exam_questions = ? WHERE id = ? AND user_id = ?`,
        )
        .bind(
          deck.title,
          deck.description,
          deck.language,
          deck.source,
          deck.sourceLabel,
          deck.cert || '',
          deck.demo ? 1 : 0,
          deck.studyGuide ? JSON.stringify(deck.studyGuide) : null,
          JSON.stringify(deck.examQuestions ?? []),
          deck.id,
          deck.userId,
        )
        .run()
    } else {
      await this.db
        .prepare(
          `INSERT INTO decks (id, user_id, title, description, language, source, source_label, cert, demo, created_at, study_guide, exam_questions) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          deck.id,
          deck.userId,
          deck.title,
          deck.description,
          deck.language,
          deck.source,
          deck.sourceLabel,
          deck.cert || '',
          deck.demo ? 1 : 0,
          deck.createdAt,
          deck.studyGuide ? JSON.stringify(deck.studyGuide) : null,
          JSON.stringify(deck.examQuestions ?? []),
        )
        .run()
    }
    for (let index = 0; index < deck.cards.length; index += 1) {
      const card = deck.cards[index]
      await this.db
        .prepare(
          `INSERT INTO cards (id, deck_id, user_id, front, back, explanation, ease, interval, repetitions, due, lapses, position)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          card.id,
          deck.id,
          deck.userId,
          card.front,
          card.back,
          card.explanation,
          card.ease,
          card.interval,
          card.repetitions,
          card.due,
          card.lapses,
          index,
        )
        .run()
    }
  }

  private async replaceExamRows(userId: string, attempts: ExamAttempt[], missed: MissedQuestion[]): Promise<void> {
    await this.db.prepare('DELETE FROM exam_attempts WHERE user_id = ?').bind(userId).run()
    for (const attempt of attempts.slice(0, 30)) {
      await this.db
        .prepare(
          `INSERT INTO exam_attempts (id, user_id, deck_id, mode, correct, total, duration_ms, readiness, topic_stats, missed_ids, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          attempt.id,
          userId,
          attempt.deckId,
          attempt.mode,
          attempt.correct,
          attempt.total,
          attempt.durationMs,
          attempt.readiness,
          JSON.stringify(attempt.topicStats),
          JSON.stringify(attempt.missedIds),
          attempt.createdAt,
        )
        .run()
    }
    await this.db.prepare('DELETE FROM missed_questions WHERE user_id = ?').bind(userId).run()
    for (const item of missed.slice(0, 200)) {
      await this.db
        .prepare(
          `INSERT INTO missed_questions (id, user_id, deck_id, question_id, prompt, choices_json, correct_choice_id, explanation, topic, misses, last_missed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          item.id,
          userId,
          item.deckId,
          item.questionId,
          item.prompt,
          JSON.stringify(item.choices),
          item.correctChoiceId,
          item.explanation,
          item.topic,
          item.misses,
          item.lastMissedAt,
        )
        .run()
    }
  }

  private async insertQuiz(userId: string, attempt: QuizAttempt): Promise<void> {
    await this.db
      .prepare('INSERT INTO quiz_attempts (id, user_id, deck_id, correct, total, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(attempt.id, userId, attempt.deckId, attempt.correct, attempt.total, attempt.durationMs, attempt.createdAt)
      .run()
  }
}

type DeckRow = {
  id: string
  user_id: string
  title: string
  description: string
  language: string
  source: string
  source_label: string
  cert?: string | null
  demo: number
  created_at: string
  study_guide?: string | null
  exam_questions?: string | null
}

type CardRow = {
  id: string
  deck_id: string
  front: string
  back: string
  explanation: string
  ease: number
  interval: number
  repetitions: number
  due: string
  lapses: number
  position: number
}

type ProgressRow = {
  streak: number
  last_study_date: string | null
  reviews_total: number
  again_count: number
  hard_count: number
  good_count: number
  easy_count: number
  exam_attempts_json?: string | null
  missed_json?: string | null
  mastered_json?: string | null
}

function parseJson(value: string | null | undefined): unknown {
  if (!value) return null
  try {
    return JSON.parse(value) as unknown
  } catch {
    return null
  }
}

function deckFromRows(row: DeckRow, cards: CardRow[]): DeckRecord {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    language: row.language === 'es' ? 'es' : 'en',
    source: row.source,
    sourceLabel: row.source_label,
    cert: row.cert ?? '',
    demo: Boolean(row.demo),
    createdAt: row.created_at,
    examQuestions: parseExamQuestions(parseJson(row.exam_questions)),
    studyGuide: parseStudyGuide(parseJson(row.study_guide)),
    cards: cards
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((card) => ({
        id: card.id,
        front: card.front,
        back: card.back,
        explanation: card.explanation,
        ease: card.ease,
        interval: card.interval,
        repetitions: card.repetitions,
        due: card.due,
        lapses: card.lapses,
      })),
  }
}

export function createStore(db?: D1Database, override?: AppStore): AppStore {
  if (override) return override
  if (db) return new D1Store(db)
  return sharedMemory
}

export function userIsPro(user: UserRecord): boolean {
  if (user.plan !== 'pro') return false
  return user.planStatus === 'active' || user.planStatus === 'trialing' || user.planStatus === 'past_due'
}

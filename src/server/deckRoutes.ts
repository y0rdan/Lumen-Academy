import { normalizeCert } from '../data/certs'
import { FREE_DECK_LIMIT } from '../lib/limits'
import { mergeExamAttempts, mergeMastered, mergeMissed, parseExamAttempts, parseExamQuestions, parseMasteredIds, parseMissed, parseStudyGuide } from '../lib/studyPersist'
import type { Card, Deck, Grade, Progress, QuizAttempt } from '../types'
import { json } from './http'
import type { AppStore, DeckRecord, UserRecord } from './store'
import { userIsPro } from './store'

const GRADES = new Set<Grade>(['again', 'hard', 'good', 'easy'])

function deckLimit(user: UserRecord): number {
  return userIsPro(user) ? Number.POSITIVE_INFINITY : FREE_DECK_LIMIT
}

export function toClientDeck(deck: DeckRecord): Deck {
  return {
    id: deck.id,
    title: deck.title,
    description: deck.description,
    language: deck.language,
    source: (['starter', 'notes', 'pdf', 'txt', 'youtube', 'test'].includes(deck.source) ? deck.source : 'notes') as Deck['source'],
    sourceLabel: deck.sourceLabel,
    cert: deck.cert || '',
    demo: deck.demo,
    createdAt: deck.createdAt,
    cards: deck.cards,
    examQuestions: deck.examQuestions ?? [],
    studyGuide: deck.studyGuide ?? null,
  }
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

function parseCard(value: unknown, fallbackDue: string): Card | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const front = cleanText(record.front, 280)
  const back = cleanText(record.back, 500)
  if (front.length < 1 || back.length < 1) return null
  const id = cleanText(record.id, 80) || `card_${front.slice(0, 12)}`
  return {
    id,
    front,
    back,
    explanation: cleanText(record.explanation, 500),
    ease: typeof record.ease === 'number' && record.ease >= 1.3 ? record.ease : 2.5,
    interval: typeof record.interval === 'number' && record.interval >= 0 ? Math.round(record.interval) : 0,
    repetitions: typeof record.repetitions === 'number' && record.repetitions >= 0 ? Math.round(record.repetitions) : 0,
    due: cleanText(record.due, 40) || fallbackDue,
    lapses: typeof record.lapses === 'number' && record.lapses >= 0 ? Math.round(record.lapses) : 0,
  }
}

export function parseDeck(value: unknown, nowIso: string): DeckRecord | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const title = cleanText(record.title, 120)
  if (!title) return null
  const language = record.language === 'es' ? 'es' : record.language === 'en' ? 'en' : null
  if (!language) return null
  const source = typeof record.source === 'string' ? record.source : 'notes'
  const cardsIn = Array.isArray(record.cards) ? record.cards.slice(0, 200) : []
  const due = nowIso.slice(0, 10)
  const cards = cardsIn.map((card) => parseCard(card, due)).filter((card): card is Card => Boolean(card))
  if (cards.length === 0) return null
  const seen = new Set<string>()
  const unique = cards.filter((card) => {
    if (seen.has(card.id)) return false
    seen.add(card.id)
    return true
  })
  return {
    id: cleanText(record.id, 80) || `deck_${title.slice(0, 16)}`,
    userId: '',
    title,
    description: cleanText(record.description, 400),
    language,
    source: ['starter', 'notes', 'pdf', 'txt', 'youtube', 'test'].includes(source) ? source : 'notes',
    sourceLabel: cleanText(record.sourceLabel, 300),
    cert: normalizeCert(record.cert),
    demo: Boolean(record.demo),
    createdAt: cleanText(record.createdAt, 40) || nowIso,
    cards: unique,
    examQuestions: parseExamQuestions(record.examQuestions),
    studyGuide: parseStudyGuide(record.studyGuide),
  }
}

function parseProgress(value: unknown): Progress | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const attempts = Array.isArray(record.quizAttempts) ? record.quizAttempts : []
  const quizAttempts: QuizAttempt[] = []
  for (const item of attempts.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue
    const attempt = item as Record<string, unknown>
    const id = cleanText(attempt.id, 80)
    if (!id) continue
    quizAttempts.push({
      id,
      deckId: typeof attempt.deckId === 'string' ? attempt.deckId.slice(0, 80) : null,
      correct: typeof attempt.correct === 'number' ? attempt.correct : 0,
      total: typeof attempt.total === 'number' ? attempt.total : 0,
      durationMs: typeof attempt.durationMs === 'number' ? attempt.durationMs : 0,
      createdAt: cleanText(attempt.createdAt, 40) || new Date().toISOString(),
    })
  }
  return {
    streak: typeof record.streak === 'number' ? record.streak : 0,
    lastStudyDate: typeof record.lastStudyDate === 'string' ? record.lastStudyDate.slice(0, 40) : null,
    reviewsTotal: typeof record.reviewsTotal === 'number' ? record.reviewsTotal : 0,
    againCount: typeof record.againCount === 'number' ? record.againCount : 0,
    hardCount: typeof record.hardCount === 'number' ? record.hardCount : 0,
    goodCount: typeof record.goodCount === 'number' ? record.goodCount : 0,
    easyCount: typeof record.easyCount === 'number' ? record.easyCount : 0,
    quizAttempts,
    examAttempts: parseExamAttempts(record.examAttempts),
    missed: parseMissed(record.missed),
    masteredIds: parseMasteredIds(record.masteredIds),
  }
}

function mergeProgress(current: Progress, incoming: Progress): Progress {
  const byId = new Map<string, QuizAttempt>()
  for (const attempt of [...incoming.quizAttempts, ...current.quizAttempts]) byId.set(attempt.id, attempt)
  const last = [current.lastStudyDate, incoming.lastStudyDate].filter((value): value is string => Boolean(value)).sort().at(-1) ?? null
  const masteredIds = mergeMastered(current.masteredIds ?? [], incoming.masteredIds ?? [], incoming.missed ?? [])
  return {
    streak: Math.max(current.streak, incoming.streak),
    lastStudyDate: last,
    reviewsTotal: Math.max(current.reviewsTotal, incoming.reviewsTotal),
    againCount: Math.max(current.againCount, incoming.againCount),
    hardCount: Math.max(current.hardCount, incoming.hardCount),
    goodCount: Math.max(current.goodCount, incoming.goodCount),
    easyCount: Math.max(current.easyCount, incoming.easyCount),
    quizAttempts: [...byId.values()].slice(0, 20),
    examAttempts: mergeExamAttempts(current.examAttempts ?? [], incoming.examAttempts ?? []),
    masteredIds,
    missed: mergeMissed(current.missed ?? [], incoming.missed ?? [], masteredIds),
  }
}

async function canInsert(store: AppStore, user: UserRecord, deck: DeckRecord): Promise<boolean> {
  if (deck.source === 'starter') return true
  const existing = await store.getDeck(user.id, deck.id)
  if (existing) return true
  const count = await store.countUserDecks(user.id)
  return count < deckLimit(user)
}

export async function handleDeckRoutes(
  request: Request,
  store: AppStore,
  user: UserRecord | null,
  pathname: string,
  nowIso: string,
): Promise<Response | null> {
  if (!pathname.startsWith('/api/decks') && pathname !== '/api/progress' && pathname !== '/api/progress/reset' && pathname !== '/api/sync') return null
  if (!user) return json({ ok: false, error: 'unauthorized' }, 401)

  if (pathname === '/api/decks' && request.method === 'GET') {
    const decks = await store.listDecks(user.id)
    const progress = await store.getProgress(user.id)
    return json({ ok: true, decks: decks.map(toClientDeck), progress })
  }

  if (pathname === '/api/decks' && request.method === 'POST') {
    const body = await request.json().catch(() => null)
    const deck = parseDeck(body, nowIso)
    if (!deck) return json({ ok: false, error: 'invalid' }, 400)
    deck.userId = user.id
    if (!(await canInsert(store, user, deck))) return json({ ok: false, error: 'deck_limit', limit: FREE_DECK_LIMIT }, 403)
    const existing = await store.getDeck(user.id, deck.id)
    try {
      if (existing) await store.replaceDeck(deck)
      else await store.insertDeck(deck)
    } catch {
      return json({ ok: false, error: 'not_found' }, 404)
    }
    return json({ ok: true, deck: toClientDeck(deck) }, existing ? 200 : 201)
  }

  if (pathname === '/api/progress' && request.method === 'GET') {
    return json({ ok: true, progress: await store.getProgress(user.id) })
  }

  if (pathname === '/api/progress/reset' && request.method === 'POST') {
    const today = nowIso.slice(0, 10)
    const decks = await store.listDecks(user.id)
    for (const deck of decks) {
      deck.cards = deck.cards.map((card) => ({ ...card, ease: 2.5, interval: 0, repetitions: 0, lapses: 0, due: today }))
      await store.replaceDeck(deck)
    }
    const cleared = {
      streak: 0,
      longestStreak: 0,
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
    }
    await store.saveProgress(user.id, cleared)
    return json({ ok: true, progress: cleared, decks: (await store.listDecks(user.id)).map(toClientDeck) })
  }

  if (pathname === '/api/progress' && request.method === 'PUT') {
    const body = (await request.json().catch(() => null)) as { progress?: unknown } | null
    const progress = parseProgress(body?.progress ?? body)
    if (!progress) return json({ ok: false, error: 'invalid' }, 400)
    const merged = mergeProgress(await store.getProgress(user.id), progress)
    await store.saveProgress(user.id, merged)
    return json({ ok: true, progress: merged })
  }

  if (pathname === '/api/sync' && request.method === 'POST') {
    const body = (await request.json().catch(() => null)) as { decks?: unknown; progress?: unknown } | null
    const incoming = Array.isArray(body?.decks) ? body.decks.slice(0, 50) : []
    let imported = 0
    let skipped = 0
    for (const item of incoming) {
      const deck = parseDeck(item, nowIso)
      if (!deck) {
        skipped += 1
        continue
      }
      deck.userId = user.id
      if (!(await canInsert(store, user, deck))) {
        skipped += 1
        continue
      }
      const existing = await store.getDeck(user.id, deck.id)
      try {
        if (existing) {
          const byId = new Map(existing.cards.map((card) => [card.id, card]))
          for (const card of deck.cards) {
            const prior = byId.get(card.id)
            byId.set(card.id, prior ? { ...card, ease: prior.ease, interval: prior.interval, repetitions: prior.repetitions, due: prior.due, lapses: prior.lapses } : card)
          }
          deck.cards = [...byId.values()]
          await store.replaceDeck(deck)
        } else {
          await store.insertDeck(deck)
        }
      } catch {
        skipped += 1
        continue
      }
      imported += 1
    }
    const parsed = parseProgress(body?.progress)
    if (parsed) await store.saveProgress(user.id, mergeProgress(await store.getProgress(user.id), parsed))
    const decks = await store.listDecks(user.id)
    return json({ ok: true, imported, skipped, decks: decks.map(toClientDeck), progress: await store.getProgress(user.id) })
  }

  const deckMatch = pathname.match(/^\/api\/decks\/([^/]+)$/)
  if (deckMatch && request.method === 'GET') {
    const deck = await store.getDeck(user.id, decodeURIComponent(deckMatch[1]))
    if (!deck) return json({ ok: false, error: 'not_found' }, 404)
    return json({ ok: true, deck: toClientDeck(deck) })
  }

  if (deckMatch && (request.method === 'PUT' || request.method === 'PATCH')) {
    const deck = parseDeck(await request.json().catch(() => null), nowIso)
    if (!deck) return json({ ok: false, error: 'invalid' }, 400)
    deck.id = decodeURIComponent(deckMatch[1])
    deck.userId = user.id
    const existing = await store.getDeck(user.id, deck.id)
    if (!existing) return json({ ok: false, error: 'not_found' }, 404)
    await store.replaceDeck(deck)
    return json({ ok: true, deck: toClientDeck(deck) })
  }

  if (deckMatch && request.method === 'DELETE') {
    const removed = await store.deleteDeck(user.id, decodeURIComponent(deckMatch[1]))
    if (!removed) return json({ ok: false, error: 'not_found' }, 404)
    return json({ ok: true })
  }

  const cardMatch = pathname.match(/^\/api\/decks\/([^/]+)\/cards\/([^/]+)$/)
  if (cardMatch && request.method === 'PUT') {
    const deckId = decodeURIComponent(cardMatch[1])
    const card = parseCard(await request.json().catch(() => null), nowIso.slice(0, 10))
    if (!card) return json({ ok: false, error: 'invalid' }, 400)
    card.id = decodeURIComponent(cardMatch[2])
    const saved = await store.updateCard(user.id, deckId, card)
    if (!saved) return json({ ok: false, error: 'not_found' }, 404)
    return json({ ok: true, card })
  }

  const quizMatch = pathname.match(/^\/api\/decks\/([^/]+)\/quiz$/)
  if (quizMatch && request.method === 'POST') {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const id = cleanText(body?.id, 80)
    if (!id || typeof body?.correct !== 'number' || typeof body?.total !== 'number') return json({ ok: false, error: 'invalid' }, 400)
    const deckId = decodeURIComponent(quizMatch[1])
    const owned = await store.getDeck(user.id, deckId)
    if (!owned && deckId !== 'review') return json({ ok: false, error: 'not_found' }, 404)
    const attempt: QuizAttempt = {
      id,
      deckId: owned ? deckId : null,
      correct: body.correct,
      total: body.total,
      durationMs: typeof body.durationMs === 'number' ? body.durationMs : 0,
      createdAt: cleanText(body.createdAt, 40) || nowIso,
    }
    await store.recordQuiz(user.id, attempt)
    return json({ ok: true, attempt })
  }

  if (pathname.startsWith('/api/decks') || pathname === '/api/progress' || pathname === '/api/sync') {
    return json({ ok: false, error: 'not_found' }, 404)
  }
  return null
}

export function isGrade(value: unknown): value is Grade {
  return typeof value === 'string' && GRADES.has(value as Grade)
}

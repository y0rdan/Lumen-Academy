import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { normalizeCert } from '../data/certs'
import { assertCanAdd } from '../lib/limits'
import type { Card, Deck, DeckSource, Locale, Plan, Progress, QuizAttempt, Settings, Snapshot } from '../types'
import type { StudyRepository } from './types'

interface CardRow {
  id: string
  front: string
  back: string
  explanation: string | null
  position: number
  ease: number | string
  interval_days: number
  repetitions: number
  due_on: string
  lapses: number
}

interface DeckRow {
  id: string
  title: string
  description: string | null
  language: string
  source: string
  source_label: string | null
  cert: string | null
  is_demo: boolean
  created_at: string
  cards: CardRow[] | null
}

interface ProfileRow {
  ui_language: string
  plan: string
  streak: number | null
  last_study_date: string | null
  reviews_total: number | null
  again_count: number | null
  hard_count: number | null
  good_count: number | null
  easy_count: number | null
}

interface QuizRow {
  id: string
  deck_id: string | null
  correct: number
  total: number
  duration_ms: number
  created_at: string
}

function asLocale(value: string | null | undefined): Locale {
  return value === 'es' ? 'es' : 'en'
}

function asPlan(value: string | null | undefined): Plan {
  return value === 'pro' ? 'pro' : 'free'
}

function asSource(value: string): DeckSource {
  if (value === 'starter' || value === 'notes' || value === 'pdf' || value === 'txt' || value === 'youtube') return value
  return 'notes'
}

function mapCard(row: CardRow): Card {
  return {
    id: row.id,
    front: row.front,
    back: row.back,
    explanation: row.explanation ?? '',
    ease: Number(row.ease),
    interval: row.interval_days,
    repetitions: row.repetitions,
    due: row.due_on,
    lapses: row.lapses,
  }
}

function mapDeck(row: DeckRow): Deck {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    language: asLocale(row.language),
    source: asSource(row.source),
    sourceLabel: row.source_label ?? '',
    cert: normalizeCert(row.cert),
    demo: Boolean(row.is_demo),
    createdAt: row.created_at,
    cards: (row.cards ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map(mapCard),
  }
}

export class SupabaseRepository implements StudyRepository {
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly userId: string,
  ) {}

  async load(): Promise<Snapshot> {
    const [profileResult, deckResult, quizResult] = await Promise.all([
      this.supabase.from('profiles').select('*').eq('id', this.userId).maybeSingle(),
      this.supabase
        .from('decks')
        .select(
          'id, title, description, language, source, source_label, cert, is_demo, created_at, cards(id, front, back, explanation, position, ease, interval_days, repetitions, due_on, lapses)',
        )
        .order('created_at', { ascending: false }),
      this.supabase.from('quiz_attempts').select('*').order('created_at', { ascending: false }).limit(20),
    ])
    if (profileResult.error) throw profileResult.error
    if (deckResult.error) throw deckResult.error
    if (quizResult.error) throw quizResult.error

    let profile = profileResult.data as ProfileRow | null
    if (!profile) {
      const inserted = await this.supabase.from('profiles').insert({ id: this.userId }).select('*').single()
      if (inserted.error) throw inserted.error
      profile = inserted.data as ProfileRow
    }

    const settings: Settings = { language: asLocale(profile.ui_language), plan: asPlan(profile.plan) }
    const progress: Progress = {
      streak: profile.streak ?? 0,
      lastStudyDate: profile.last_study_date,
      reviewsTotal: profile.reviews_total ?? 0,
      againCount: profile.again_count ?? 0,
      hardCount: profile.hard_count ?? 0,
      goodCount: profile.good_count ?? 0,
      easyCount: profile.easy_count ?? 0,
      quizAttempts: ((quizResult.data ?? []) as QuizRow[]).map((row) => ({
        id: row.id,
        deckId: row.deck_id,
        correct: row.correct,
        total: row.total,
        durationMs: row.duration_ms,
        createdAt: row.created_at,
      })),
    }
    return { decks: ((deckResult.data ?? []) as DeckRow[]).map(mapDeck), settings, progress }
  }

  async addDeck(deck: Deck): Promise<void> {
    const snap = await this.load()
    assertCanAdd(snap.decks, snap.settings.plan, deck)
    await this.insertDeck(deck)
  }

  async deleteDeck(id: string): Promise<void> {
    const { error } = await this.supabase.from('decks').delete().eq('id', id).eq('user_id', this.userId)
    if (error) throw error
  }

  async updateDeck(deck: Deck): Promise<void> {
    const { error } = await this.supabase.from('decks').update({ title: deck.title, description: deck.description }).eq('id', deck.id).eq('user_id', this.userId)
    if (error) throw error
  }

  async resetProgress(): Promise<void> {
    const snap = await this.load()
    const today = new Date().toISOString().slice(0, 10)
    for (const deck of snap.decks) {
      for (const card of deck.cards) {
        await this.updateCard(deck.id, { ...card, ease: 2.5, interval: 0, repetitions: 0, lapses: 0, due: today })
      }
    }
    await this.saveProgress({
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
    })
    const attempts = await this.supabase.from('quiz_attempts').delete().eq('user_id', this.userId)
    if (attempts.error) throw attempts.error
  }

  async updateCard(_deckId: string, card: Card): Promise<void> {
    const { error } = await this.supabase
      .from('cards')
      .update({
        front: card.front,
        back: card.back,
        explanation: card.explanation,
        ease: card.ease,
        interval_days: card.interval,
        repetitions: card.repetitions,
        due_on: card.due,
        lapses: card.lapses,
      })
      .eq('id', card.id)
      .eq('user_id', this.userId)
    if (error) throw error
  }

  async saveProgress(progress: Progress): Promise<void> {
    const { error } = await this.supabase
      .from('profiles')
      .update({
        streak: progress.streak,
        last_study_date: progress.lastStudyDate,
        reviews_total: progress.reviewsTotal,
        again_count: progress.againCount,
        hard_count: progress.hardCount,
        good_count: progress.goodCount,
        easy_count: progress.easyCount,
      })
      .eq('id', this.userId)
    if (error) throw error
  }

  async saveSettings(settings: Settings): Promise<void> {
    const { error } = await this.supabase
      .from('profiles')
      .update({ ui_language: settings.language })
      .eq('id', this.userId)
    if (error) throw error
  }

  async recordQuiz(attempt: QuizAttempt): Promise<void> {
    const { error } = await this.supabase.from('quiz_attempts').upsert({
      id: attempt.id,
      user_id: this.userId,
      deck_id: attempt.deckId,
      correct: attempt.correct,
      total: attempt.total,
      duration_ms: attempt.durationMs,
      created_at: attempt.createdAt,
    })
    if (error) throw error
  }

  async replaceAll(snapshot: Snapshot): Promise<void> {
    const deleted = await this.supabase.from('decks').delete().eq('user_id', this.userId)
    if (deleted.error) throw deleted.error
    const attempts = await this.supabase.from('quiz_attempts').delete().eq('user_id', this.userId)
    if (attempts.error) throw attempts.error
    await this.saveSettings(snapshot.settings)
    await this.saveProgress(snapshot.progress)
    for (const deck of [...snapshot.decks].reverse()) await this.insertDeck(deck)
    for (const attempt of snapshot.progress.quizAttempts) await this.recordQuiz(attempt)
  }

  private async insertDeck(deck: Deck): Promise<void> {
    const inserted = await this.supabase.from('decks').insert({
      id: deck.id,
      user_id: this.userId,
      title: deck.title,
      description: deck.description,
      language: deck.language,
      source: deck.source,
      source_label: deck.sourceLabel,
      cert: deck.cert || '',
      is_starter: deck.source === 'starter',
      is_demo: deck.demo,
      created_at: deck.createdAt,
    })
    if (inserted.error) throw inserted.error
    if (deck.cards.length === 0) return
    const cards = await this.supabase.from('cards').insert(
      deck.cards.map((card, position) => ({
        id: card.id,
        deck_id: deck.id,
        user_id: this.userId,
        front: card.front,
        back: card.back,
        explanation: card.explanation,
        position,
        ease: card.ease,
        interval_days: card.interval,
        repetitions: card.repetitions,
        due_on: card.due,
        lapses: card.lapses,
      })),
    )
    if (cards.error) throw cards.error
  }
}

export async function createSupabaseRepository(url: string, anonKey: string): Promise<StudyRepository> {
  const supabase = createClient(url, anonKey)
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) throw new Error('SUPABASE_AUTH_REQUIRED')
  return new SupabaseRepository(supabase, data.user.id)
}

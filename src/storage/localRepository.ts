import { createSeed, isLegacySeed } from '../data/samples'
import { assertCanAdd } from '../lib/limits'
import type { Card, Deck, Progress, QuizAttempt, Settings, Snapshot } from '../types'
import type { StudyRepository } from './types'

const KEY = 'lumen-academy.snapshot.v1'

export function peekLocalSnapshot(): Snapshot | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isSnapshot(parsed) ? parsed : null
  } catch {
    return null
  }
}

function isSnapshot(value: unknown): value is Snapshot {
  if (!value || typeof value !== 'object') return false
  const snapshot = value as Snapshot
  return (
    Array.isArray(snapshot.decks) &&
    snapshot.progress !== null &&
    typeof snapshot.progress === 'object' &&
    snapshot.settings !== null &&
    typeof snapshot.settings === 'object' &&
    (snapshot.settings.language === 'en' || snapshot.settings.language === 'es') &&
    (snapshot.settings.plan === 'free' || snapshot.settings.plan === 'pro')
  )
}

export class LocalStorageRepository implements StudyRepository {
  private snap: Snapshot | null = null
  private chain: Promise<unknown> = Promise.resolve()

  async load(): Promise<Snapshot> {
    return this.run(() => {
      if (this.snap) return structuredClone(this.snap)
      try {
        const raw = localStorage.getItem(KEY)
        if (raw) {
          const parsed: unknown = JSON.parse(raw)
          if (isSnapshot(parsed)) {
            this.snap = isLegacySeed(parsed) ? { ...createSeed(), settings: parsed.settings } : parsed
            if (this.snap !== parsed) this.persist()
            return structuredClone(this.snap)
          }
        }
      } catch {
        // Corrupt storage falls through to a fresh starter snapshot.
      }
      this.snap = createSeed()
      this.persist()
      return structuredClone(this.snap)
    })
  }

  async addDeck(deck: Deck): Promise<void> {
    return this.run(() => {
      const snap = this.require()
      assertCanAdd(snap.decks, snap.settings.plan, deck)
      this.snap = { ...snap, decks: [deck, ...snap.decks.filter((item) => item.id !== deck.id)] }
      this.persist()
    })
  }

  async deleteDeck(id: string): Promise<void> {
    return this.run(() => {
      const snap = this.require()
      this.snap = { ...snap, decks: snap.decks.filter((deck) => deck.id !== id) }
      this.persist()
    })
  }

  async updateDeck(deck: Deck): Promise<void> {
    return this.run(() => {
      const snap = this.require()
      this.snap = { ...snap, decks: snap.decks.map((item) => (item.id === deck.id ? deck : item)) }
      this.persist()
    })
  }

  async resetProgress(): Promise<void> {
    return this.run(() => {
      const snap = this.require()
      const today = new Date()
      const due = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
      this.snap = {
        ...snap,
        progress: {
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
        },
        decks: snap.decks.map((deck) => ({
          ...deck,
          cards: deck.cards.map((card) => ({ ...card, ease: 2.5, interval: 0, repetitions: 0, lapses: 0, due })),
        })),
      }
      this.persist()
    })
  }

  async updateCard(deckId: string, card: Card): Promise<void> {
    return this.run(() => {
      const snap = this.require()
      this.snap = {
        ...snap,
        decks: snap.decks.map((deck) =>
          deck.id === deckId ? { ...deck, cards: deck.cards.map((item) => (item.id === card.id ? card : item)) } : deck,
        ),
      }
      this.persist()
    })
  }

  async saveProgress(progress: Progress): Promise<void> {
    return this.run(() => {
      const snap = this.require()
      this.snap = { ...snap, progress }
      this.persist()
    })
  }

  async saveSettings(settings: Settings): Promise<void> {
    return this.run(() => {
      const snap = this.require()
      this.snap = { ...snap, settings }
      this.persist()
    })
  }

  async recordQuiz(attempt: QuizAttempt): Promise<void> {
    return this.run(() => {
      const snap = this.require()
      if (snap.progress.quizAttempts.some((item) => item.id === attempt.id)) return
      this.snap = {
        ...snap,
        progress: {
          ...snap.progress,
          quizAttempts: [attempt, ...snap.progress.quizAttempts].slice(0, 20),
        },
      }
      this.persist()
    })
  }

  async replaceAll(snapshot: Snapshot): Promise<void> {
    return this.run(() => {
      this.snap = snapshot
      this.persist()
    })
  }

  private require(): Snapshot {
    if (!this.snap) throw new Error('Repository is not loaded')
    return this.snap
  }

  private run<T>(task: () => T): Promise<T> {
    const next = this.chain.then(task)
    this.chain = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }

  private persist(): void {
    if (!this.snap) return
    try {
      localStorage.setItem(KEY, JSON.stringify(this.snap))
    } catch {
      // Private mode can reject writes. The in-memory copy still drives the session.
    }
  }
}

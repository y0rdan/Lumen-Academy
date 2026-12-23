import { loadAccountSnapshot } from '../lib/accountApi'
import { apiUrl } from '../lib/apiBase'
import type { Card, Deck, Progress, QuizAttempt, Settings, Snapshot } from '../types'
import { peekLocalSnapshot } from './localRepository'
import type { StudyRepository } from './types'

async function send(path: string, method: string, body?: unknown): Promise<void> {
  const response = await fetch(apiUrl(path), {
    method,
    credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new Error(String(response.status))
}

export class AccountRepository implements StudyRepository {
  private settings: Settings = { language: 'en', plan: 'free' }

  async load(): Promise<Snapshot> {
    const remote = await loadAccountSnapshot()
    const local = peekLocalSnapshot()
    return {
      decks: remote.decks,
      progress: remote.progress,
      settings: {
        language: local?.settings.language ?? 'en',
        plan: this.settings.plan,
      },
    }
  }

  setPlan(plan: Settings['plan']) {
    this.settings.plan = plan
  }

  async addDeck(deck: Deck): Promise<void> {
    await send('/api/decks', 'POST', deck)
  }

  async deleteDeck(id: string): Promise<void> {
    await send(`/api/decks/${encodeURIComponent(id)}`, 'DELETE')
  }

  async updateDeck(deck: Deck): Promise<void> {
    await send(`/api/decks/${encodeURIComponent(deck.id)}`, 'PUT', deck)
  }

  async resetProgress(): Promise<void> {
    await send('/api/progress/reset', 'POST', {})
  }

  async updateCard(deckId: string, card: Card): Promise<void> {
    await send(`/api/decks/${encodeURIComponent(deckId)}/cards/${encodeURIComponent(card.id)}`, 'PUT', card)
  }

  async saveProgress(progress: Progress): Promise<void> {
    await send('/api/progress', 'PUT', { progress })
  }

  async saveSettings(settings: Settings): Promise<void> {
    this.settings = settings
    const local = peekLocalSnapshot()
    if (!local) return
    const next = { ...local, settings: { ...local.settings, language: settings.language } }
    localStorage.setItem('aegis-academy.snapshot.v1', JSON.stringify(next))
  }

  async recordQuiz(attempt: QuizAttempt): Promise<void> {
    const deckId = attempt.deckId ?? 'review'
    await send(`/api/decks/${encodeURIComponent(deckId)}/quiz`, 'POST', attempt)
  }

  async replaceAll(snapshot: Snapshot): Promise<void> {
    await send('/api/sync', 'POST', { decks: snapshot.decks, progress: snapshot.progress })
    this.settings = snapshot.settings
  }
}

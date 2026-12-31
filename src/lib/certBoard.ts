/**
 * Module overview: Certification board helpers that organize and expose certification choices or progress data to the interface.
 */

import { certByCode } from '../data/certs'
import { ensurePack } from './studyPack'
import { calculateReadiness } from './readiness'
import type { Deck, Progress } from '../types'

export function readinessForCert(code: string, decks: Deck[], progress: Progress): number {
  if (!certByCode(code)) return 0
  const mine = decks.filter((deck) => deck.cert === code)
  if (mine.length === 0) return 0
  const ids = new Set(mine.map((deck) => deck.id))
  const topics = new Set<string>()
  for (const deck of mine) {
    for (const question of ensurePack(deck).examQuestions) {
      if (question.topic.trim()) topics.add(question.topic.trim())
    }
  }
  return calculateReadiness({
    examAttempts: (progress.examAttempts ?? []).filter((attempt) => attempt.deckId && ids.has(attempt.deckId)),
    quizAttempts: progress.quizAttempts.filter((attempt) => attempt.deckId && ids.has(attempt.deckId)),
    bankTopics: [...topics],
    missedOpen: (progress.missed ?? []).filter((item) => ids.has(item.deckId)).length,
    missedCleared: (progress.masteredIds ?? []).filter((id) => [...ids].some((deckId) => id.startsWith(`${deckId}:`))).length,
  }).score
}

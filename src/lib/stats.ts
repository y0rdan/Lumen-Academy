import { isDue } from './dates'
import type { Deck, Progress, QuizAttempt } from '../types'

export const DAILY_CARD_LIMIT = 10

export function countDue(decks: readonly Deck[], today: string): number {
  return decks.reduce((sum, deck) => sum + deck.cards.filter((card) => isDue(card.due, today)).length, 0)
}

export function countDailyCards(decks: readonly Deck[], today: string, limit = DAILY_CARD_LIMIT): number {
  let count = 0
  for (const deck of decks) {
    for (const card of deck.cards) {
      if (!isDue(card.due, today)) continue
      count += 1
      if (count >= limit) return count
    }
  }
  return count
}

export function countCards(decks: readonly Deck[]): number {
  return decks.reduce((sum, deck) => sum + deck.cards.length, 0)
}

export function recallPercent(
  progress: Pick<Progress, 'againCount' | 'hardCount' | 'goodCount' | 'easyCount'>,
): number {
  const total = progress.againCount + progress.hardCount + progress.goodCount + progress.easyCount
  if (total === 0) return 0
  return Math.round(((progress.goodCount + progress.easyCount) / total) * 100)
}

export function latestQuiz(progress: Progress, deckId: string): QuizAttempt | null {
  return progress.quizAttempts.find((attempt) => attempt.deckId === deckId) ?? null
}

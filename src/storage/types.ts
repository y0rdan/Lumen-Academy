import type { Card, Deck, Progress, QuizAttempt, Settings, Snapshot } from '../types'

export interface StudyRepository {
  load(): Promise<Snapshot>
  addDeck(deck: Deck): Promise<void>
  updateDeck(deck: Deck): Promise<void>
  deleteDeck(id: string): Promise<void>
  resetProgress(): Promise<void>
  updateCard(deckId: string, card: Card): Promise<void>
  saveProgress(progress: Progress): Promise<void>
  saveSettings(settings: Settings): Promise<void>
  recordQuiz(attempt: QuizAttempt): Promise<void>
  replaceAll(snapshot: Snapshot): Promise<void>
}

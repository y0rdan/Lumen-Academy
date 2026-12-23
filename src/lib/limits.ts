import type { Plan } from '../types'

export const FREE_DECK_LIMIT = 2

export class DeckLimitError extends Error {
  readonly code = 'DECK_LIMIT'
  constructor() {
    super('DECK_LIMIT')
    this.name = 'DeckLimitError'
  }
}

export function isUserDeck(deck: { source: string }): boolean {
  return deck.source !== 'starter'
}

export function userDeckCount(decks: readonly { source: string }[]): number {
  return decks.filter(isUserDeck).length
}

export function canCreateDeck(decks: readonly { source: string }[], plan: Plan): boolean {
  if (plan === 'pro') return true
  return userDeckCount(decks) < FREE_DECK_LIMIT
}

export function freeDeckUsage(decks: readonly { source: string }[]): { used: number; limit: number } {
  return { used: userDeckCount(decks), limit: FREE_DECK_LIMIT }
}

export function assertCanAdd(
  decks: readonly { id: string; source: string }[],
  plan: Plan,
  deck: { id: string; source: string },
): void {
  if (decks.some((item) => item.id === deck.id)) return
  if (deck.source === 'starter') return
  if (!canCreateDeck(decks, plan)) throw new DeckLimitError()
}
